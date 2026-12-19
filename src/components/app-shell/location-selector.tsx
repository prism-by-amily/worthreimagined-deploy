"use client";

import { ChevronDown, MapPin } from "lucide-react";
import styles from "@/components/inventory/stock-form.module.css";

export type RestaurantLocation = { id: string; name: string; organisationName?: string };

// Supply only server-authorised locations. Organisations must never be treated
// as locations. The caller must revalidate future selections on the server.
type LocationSelectorProps = {
  locations?: readonly RestaurantLocation[];
  selectedId?: string;
  loading?: boolean;
  onSelect?: (id: string) => void;
  available?: boolean;
  error?: string;
};

export function LocationSelector({ locations = [], selectedId = "", loading = false, onSelect, available = true, error = "" }: LocationSelectorProps) {
  const name = (location: RestaurantLocation) => location.organisationName ? `${location.organisationName} / ${location.name}` : location.name;
  const selected = locations.find((location) => location.id === selectedId);
  const placeholder = locations.length ? "Select restaurant" : available ? "Set up a restaurant" : "Locations awaiting setup";
  const unavailable = loading || locations.length === 0 || !onSelect;
  return (
    <div className="app-location" title={!available ? "Restaurant locations are awaiting database activation" : !locations.length ? "Add a restaurant using Add stock" : selected && name(selected)}>
      <MapPin size={17} strokeWidth={1.7} aria-hidden="true" />
      <label className="sr-only" htmlFor="restaurant-location">Restaurant location</label>
      <div className="app-location-field">
        <select id="restaurant-location" value={selectedId} disabled={unavailable} onChange={(event) => onSelect?.(event.target.value)} aria-describedby={unavailable ? "location-availability" : undefined}>
          <option value="" disabled>{placeholder}</option>
          {locations.map((location) => <option key={location.id} value={location.id}>{name(location)}</option>)}
        </select>
        <span className="app-location-name" aria-hidden="true">{selected ? name(selected) : placeholder}</span>
      </div>
      <ChevronDown size={14} aria-hidden="true" />
      <span id="location-availability" className="sr-only">{!available ? "Restaurant locations are awaiting database activation." : !locations.length ? "Use Add stock to set up a restaurant." : "Location changes are temporarily disabled while a stock form or request is active."}</span>
      {error && <span className={styles.locationError} role="alert">{error}</span>}
    </div>
  );
}
