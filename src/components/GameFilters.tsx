import type { GameFilters } from "../types";

export default function GameFiltersView({
  value, onChange, openings
}: {
  value: GameFilters;
  onChange: (next: GameFilters) => void;
  openings: string[];
}) {
  const set = (key: keyof GameFilters, v: string) => onChange({ ...value, [key]: v });
  return <section className="filters">
    <input placeholder="Search opponent / opening…" value={value.q} onChange={e => set("q", e.target.value)} />
    <select value={value.opening} onChange={e => set("opening", e.target.value)}>
      <option value="">All openings</option>
      {openings.map(o => <option key={o}>{o}</option>)}
    </select>
    <select value={value.result} onChange={e => set("result", e.target.value)}>
      <option value="">All results</option><option value="win">Wins</option><option value="loss">Losses</option><option value="draw">Draws</option>
    </select>
    <select value={value.color} onChange={e => set("color", e.target.value)}>
      <option value="">Both colours</option><option value="white">White</option><option value="black">Black</option>
    </select>
  </section>;
}
