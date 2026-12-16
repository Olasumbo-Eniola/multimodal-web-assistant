import type { StructTreeNode } from "pdfjs-dist/types/src/display/api";

import { isRecord } from "@/shared/guards";
import type { PdfTextField } from "../types";

type TreeNode = StructTreeNode & { alt?: string };

export function readTaggedTextFields(
  tree: StructTreeNode,
  annotations: readonly unknown[],
): ReadonlyMap<string, PdfTextField> {
  const widgetsById = new Map<string, Record<string, unknown>>();
  for (const annotation of annotations) {
    if (
      !isRecord(annotation) ||
      annotation.subtype !== "Widget" ||
      annotation.fieldType !== "Tx"
    )
      continue;
    if (
      typeof annotation.id !== "string" ||
      annotation.hidden === true ||
      annotation.password === true
    )
      continue;
    widgetsById.set(annotation.id, annotation);
  }

  const fieldsByTagReference = new Map<string, PdfTextField>();

  function visit(node: TreeNode, parentForm?: TreeNode) {
    const form = node.role === "Form" ? node : parentForm;
    for (const child of node.children) {
      if ("role" in child) {
        visit(child, form);
        continue;
      }
      if (!form || (child.type !== "annotation" && child.type !== "object"))
        continue;

      const widgetId = child.id.replace(/^pdfjs_internal_id_/, "");
      const widget = widgetsById.get(widgetId);
      if (!widget) continue;

      const widgetLabel =
        typeof widget.alternativeText === "string"
          ? widget.alternativeText.trim()
          : "";
      fieldsByTagReference.set(child.id, {
        widgetId,
        label: widgetLabel || form.alt?.trim() || null,
        value: typeof widget.fieldValue === "string" ? widget.fieldValue : "",
        multiline: widget.multiLine === true,
        readOnly: widget.readOnly === true,
      });
    }
  }

  visit(tree);
  return fieldsByTagReference;
}
