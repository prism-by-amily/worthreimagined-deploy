export type InvalidStockField = { field: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement; message: string };

// The browser's constraints remain the source of truth for required/range/type
// checks. Explicit ARIA attributes also expose the errors to screen readers.
export function validateStockFields(form: HTMLFormElement, errorId: string): InvalidStockField[] {
  const errors: InvalidStockField[] = [];
  for (const field of form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea")) {
    const missing = field.required && !field.value.trim();
    if (field.willValidate && (missing || !field.validity.valid)) {
      field.setAttribute("data-stock-invalid", "true");
      field.setAttribute("aria-invalid", "true");
      field.setAttribute("aria-errormessage", errorId);
      const label = Array.from(field.labels?.[0]?.childNodes ?? [])
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent).join("").trim().replace(/\s*\*$/, "");
      const batch = field.closest<HTMLElement>("[data-batch-label]")?.dataset.batchLabel;
      errors.push({ field, message: `${batch ? `${batch} · ` : ""}${label || "Check this field"}: ${missing ? "This field is required." : field.validationMessage}` });
    } else if (field.hasAttribute("data-stock-invalid")) {
      field.removeAttribute("data-stock-invalid");
      field.removeAttribute("aria-invalid");
      field.removeAttribute("aria-errormessage");
    }
  }
  return errors;
}
