'use client';

import { CITIES, KNOWN_ALLERGENS, type City } from '@/lib/domain/constants';
import { LOCALITIES } from '@/lib/domain/geo';

export interface ProfileFieldValues {
  city: City;
  locality: string;
  diet: string;
  allergens: string[];
  budget: number;
}

const DIET_OPTIONS = [
  { value: 'veg', label: 'Vegetarian' },
  { value: 'eggetarian', label: 'Eggetarian' },
  { value: 'jain', label: 'Jain' },
  { value: 'nonveg', label: 'Non-veg' },
];

/** City, locality, diet, allergens and budget: shared by sign-up, guest start and the profile page. */
export function ProfileFields({
  value,
  onChange,
}: {
  value: ProfileFieldValues;
  onChange: (next: ProfileFieldValues) => void;
}) {
  const set = (patch: Partial<ProfileFieldValues>) => onChange({ ...value, ...patch });
  const toggleAllergen = (a: string) =>
    set({ allergens: value.allergens.includes(a) ? value.allergens.filter((x) => x !== a) : [...value.allergens, a] });

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3">
        <label>
          <span className="label">City</span>
          <select
            className="input"
            value={value.city}
            onChange={(e) => {
              const city = e.target.value as City;
              set({ city, locality: LOCALITIES[city][0].name });
            }}
          >
            {CITIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Area</span>
          <select className="input" value={value.locality} onChange={(e) => set({ locality: e.target.value })}>
            {LOCALITIES[value.city].map((l) => (
              <option key={l.name}>{l.name}</option>
            ))}
          </select>
        </label>
      </div>

      <div>
        <span className="label">Diet</span>
        <div className="flex flex-wrap gap-2">
          {DIET_OPTIONS.map((d) => (
            <button
              type="button"
              key={d.value}
              onClick={() => set({ diet: d.value })}
              className={`rounded-full border px-3 py-1 text-sm ${
                value.diet === d.value ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-stone-300 text-stone-700'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className="label">Allergies</span>
        <div className="flex flex-wrap gap-2">
          {KNOWN_ALLERGENS.map((a) => (
            <button
              type="button"
              key={a}
              onClick={() => toggleAllergen(a)}
              className={`rounded-full border px-3 py-1 text-sm ${
                value.allergens.includes(a) ? 'border-red-400 bg-red-50 text-red-700' : 'border-stone-300 text-stone-700'
              }`}
            >
              {value.allergens.includes(a) ? '✕ ' : ''}
              {a.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      <label>
        <span className="label">Default budget per order (₹)</span>
        <input
          className="input"
          type="number"
          min={50}
          max={100000}
          step={50}
          value={value.budget}
          onChange={(e) => set({ budget: Number(e.target.value) })}
        />
      </label>
    </div>
  );
}
