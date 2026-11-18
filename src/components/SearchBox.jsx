import { SearchIcon } from './icons'

// Search field used in table toolbars
export default function SearchBox({ value, onChange, placeholder, label }) {
  return (
    <label className="search-box">
      <SearchIcon width={20} height={20} />
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}
