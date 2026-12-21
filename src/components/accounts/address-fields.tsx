import type { InputHTMLAttributes } from "react";
import type { CollectionAddress } from "@/lib/accounts/input";

/** Where charities and individuals collect from. Field names match the API's address input. */
export function AddressFields({ defaults, labelClass, inputClass, errors = {} }: { defaults?: Partial<CollectionAddress> | null; labelClass?: string; inputClass?: string; errors?: Record<string, string> }) {
  const field = (name: keyof CollectionAddress, label: string, props: InputHTMLAttributes<HTMLInputElement>, hint?: string) => (
    <label className={labelClass}>{label}
      <input className={inputClass} name={name} defaultValue={defaults?.[name] ?? ""} aria-invalid={errors[name] ? true : undefined} aria-describedby={errors[name] ? `${name}-error` : undefined} {...props} />
      {errors[name] ? <small id={`${name}-error`} role="alert">{errors[name]}</small> : hint ? <small>{hint}</small> : null}
    </label>
  );
  return <>
    {field("addressLine1", "Street address", { required: true, maxLength: 120, autoComplete: "address-line1", placeholder: "1 Market Street" })}
    {field("addressLine2", "Address line 2 (optional)", { maxLength: 120, autoComplete: "address-line2" })}
    {field("town", "Town or city", { required: true, maxLength: 80, autoComplete: "address-level2", placeholder: "Leeds" })}
    {field("postcode", "Postcode", { required: true, maxLength: 9, autoComplete: "postal-code", placeholder: "LS1 6DT", autoCapitalize: "characters" })}
    {field("collectionPhone", "Collection phone (optional)", { type: "tel", maxLength: 20, autoComplete: "tel", placeholder: "0113 496 0000" }, "Shown on your offers so people can call about collection.")}
  </>;
}

/** Reads the address fields from a submitted form, in the shape the API expects. */
export function addressFrom(form: FormData) {
  const value = (name: string) => String(form.get(name) ?? "").trim();
  return { addressLine1: value("addressLine1"), addressLine2: value("addressLine2") || null, town: value("town"), postcode: value("postcode"), collectionPhone: value("collectionPhone") || null };
}
