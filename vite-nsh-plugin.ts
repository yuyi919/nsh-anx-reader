import { parse } from "@babel/parser";
import path from "path";
import type { Plugin } from "vite";

const STATIC_PROP_NAMES = new Set(["ref", "listRef", "keyExtractor", "key"]);

interface AstNode {
  type: string;
  start?: number | null;
  end?: number | null;
  [key: string]: unknown;
}

function isAstNode(val: unknown): val is AstNode {
  return typeof val === "object" && val !== null && typeof (val as AstNode).type === "string";
}

function normalizeJsxText(raw: string): string | null {
  const lines = raw.split(/\r\n|\n|\r/);
  if (lines.length === 1) {
    return raw.length > 0 ? raw : null;
  }
  const cleaned: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (i > 0) line = line.replace(/^\s+/, "");
    if (i < lines.length - 1) line = line.replace(/\s+$/, "");
    if (line.length > 0) cleaned.push(line);
  }
  if (cleaned.length === 0) return null;
  return cleaned.join(" ");
}

function formatPropKey(name: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) ? name : JSON.stringify(name);
}

function isEventOrCallbackProp(name: string, expr: AstNode): boolean {
  if (/^on[A-Z]/.test(name)) return true;
  if (STATIC_PROP_NAMES.has(name)) return true;
  if (expr.type === "ArrowFunctionExpression" || expr.type === "FunctionExpression") return true;
  return false;
}

/**
 * Rewrites any node span `[start, end]` while recursively converting nested JSXElement / JSXFragment nodes.
 */
function renderSourceWithJsx(code: string, node: AstNode): string {
  if (node.type === "JSXElement") {
    return renderJsxElement(code, node);
  }
  if (node.type === "JSXFragment") {
    return renderJsxFragment(code, node);
  }

  const baseStart = node.start ?? 0;
  const baseEnd = node.end ?? code.length;
  const replacements: Array<{ start: number; end: number; text: string }> = [];

  const walk = (curr: unknown) => {
    if (!curr) return;
    if (Array.isArray(curr)) {
      for (const item of curr) walk(item);
      return;
    }
    if (!isAstNode(curr)) return;
    if (curr.type === "JSXElement" || curr.type === "JSXFragment") {
      replacements.push({
        start: curr.start ?? 0,
        end: curr.end ?? 0,
        text: curr.type === "JSXElement" ? renderJsxElement(code, curr) : renderJsxFragment(code, curr),
      });
      return;
    }
    for (const [k, v] of Object.entries(curr)) {
      if (k === "loc" || k === "start" || k === "end" || k === "type") continue;
      walk(v);
    }
  };

  for (const [k, v] of Object.entries(node)) {
    if (k === "loc" || k === "start" || k === "end" || k === "type") continue;
    walk(v);
  }

  if (replacements.length === 0) {
    return code.slice(baseStart, baseEnd);
  }

  replacements.sort((a, b) => a.start - b.start);
  let out = "";
  let cursor = baseStart;
  for (const rep of replacements) {
    if (rep.start < cursor) continue;
    out += code.slice(cursor, rep.start) + rep.text;
    cursor = rep.end;
  }
  out += code.slice(cursor, baseEnd);
  return out;
}

function renderJsxTagName(code: string, nameNode: AstNode): string {
  return code.slice(nameNode.start ?? 0, nameNode.end ?? 0);
}

function renderJsxChildren(code: string, rawChildren: AstNode[]): {
  isRenderFn: boolean;
  items: string[];
} {
  const items: string[] = [];
  let singleFn = false;

  for (const child of rawChildren) {
    if (child.type === "JSXText") {
      const rawText = code.slice(child.start ?? 0, child.end ?? 0);
      const text = normalizeJsxText(rawText);
      if (text !== null) {
        items.push(JSON.stringify(text));
      }
    } else if (child.type === "JSXExpressionContainer") {
      const expr = child.expression as AstNode | undefined;
      if (!expr || expr.type === "JSXEmptyExpression") continue;
      const rendered = renderSourceWithJsx(code, expr);
      if (expr.type === "ArrowFunctionExpression" || expr.type === "FunctionExpression") {
        items.push(rendered);
        singleFn = true;
      } else {
        items.push(`() => (${rendered})`);
      }
    } else if (child.type === "JSXElement") {
      items.push(renderJsxElement(code, child));
    } else if (child.type === "JSXFragment") {
      items.push(renderJsxFragment(code, child));
    }
  }

  return {
    isRenderFn: items.length === 1 && singleFn,
    items,
  };
}

function renderJsxFragment(code: string, node: AstNode): string {
  const { items } = renderJsxChildren(code, (node.children as AstNode[]) ?? []);
  return `[${items.join(", ")}]`;
}

function renderJsxElement(code: string, node: AstNode): string {
  const opening = node.openingElement as AstNode;
  const tagExpr = renderJsxTagName(code, opening.name as AstNode);
  const attributes = (opening.attributes as AstNode[]) ?? [];
  const entries: string[] = [];

  for (const attr of attributes) {
    if (attr.type === "JSXSpreadAttribute") {
      const arg = renderSourceWithJsx(code, attr.argument as AstNode);
      entries.push(`...(${arg})`);
      continue;
    }

    const nameNode = attr.name as AstNode;
    const rawName = code.slice(nameNode.start ?? 0, nameNode.end ?? 0);
    const key = formatPropKey(rawName);
    const value = attr.value as AstNode | null;

    if (!value) {
      entries.push(`${key}: true`);
      continue;
    }
    if (value.type === "StringLiteral") {
      entries.push(`${key}: ${JSON.stringify(value.value)}`);
      continue;
    }
    if (value.type === "JSXExpressionContainer") {
      const expr = value.expression as AstNode;
      if (!expr || expr.type === "JSXEmptyExpression") continue;
      const rendered = renderSourceWithJsx(code, expr);
      if (isEventOrCallbackProp(rawName, expr)) {
        entries.push(`${key}: ${rendered}`);
      } else {
        entries.push(`get ${key}() { return (${rendered}); }`);
      }
    }
  }

  const { isRenderFn, items } = renderJsxChildren(code, (node.children as AstNode[]) ?? []);
  if (isRenderFn) {
    entries.push(`children: ${items[0]}`);
  } else if (items.length === 1) {
    entries.push(`get children() { return ${items[0]}; }`);
  } else if (items.length > 1) {
    entries.push(`get children() { return [${items.join(", ")}]; }`);
  }

  const propsStr = entries.length > 0 ? `{ ${entries.join(", ")} }` : "null";
  return `__nsh_h(${tagExpr}, ${propsStr})`;
}

function transformNshTsx(code: string): string {
  const ast = parse(code, {
    sourceType: "module",
    plugins: ["typescript", "jsx"],
  }) as unknown as AstNode;

  const program = ast.program as AstNode;
  const body = renderSourceWithJsx(code, program);
  return `import { __nsh_h, If, Each } from "nsh";\n${body}`;
}

/**
 * Vite plugin that compiles `nsh-app/**\/*.tsx` using NSH's run-once fine-grained JSX semantics
 * so the web entry mounts the exact `nsh-app/App.tsx` codebase directly.
 */
export function nshWebHostPlugin(rootDir: string): Plugin {
  const hostDir = path.resolve(rootDir, "src/nsh-web-host");
  const aliasMap: Record<string, string> = {
    "virtual:nsh-app-entry": path.resolve(rootDir, "nsh-app/App.tsx"),
    nsh: path.join(hostDir, "nsh.ts"),
    "nsh/base": path.join(hostDir, "nsh-base.ts"),
    "nsh/desktop": path.join(hostDir, "nsh-desktop.ts"),
    "nsh/mobile": path.join(hostDir, "nsh-mobile.ts"),
    buffer: path.join(hostDir, "shims/buffer.ts"),
    zlib: path.join(hostDir, "shims/zlib.ts"),
    "fs/promises": path.join(hostDir, "shims/fs-promises.ts"),
    path: path.join(hostDir, "shims/path.ts"),
  };

  return {
    name: "nsh-web-host",
    enforce: "pre",
    resolveId(source) {
      if (Object.prototype.hasOwnProperty.call(aliasMap, source)) {
        return aliasMap[source];
      }
      return null;
    },
    transform(code, id) {
      const cleanId = id.split("?")[0];
      if (
        cleanId.includes("/nsh-app/") &&
        cleanId.endsWith(".tsx") &&
        !cleanId.endsWith(".test.tsx")
      ) {
        return { code: transformNshTsx(code), map: null };
      }
      return null;
    },
  };
}
