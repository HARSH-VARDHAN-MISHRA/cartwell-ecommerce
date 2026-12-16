import { FilterBody } from './FilterBody'
import { idOf, type ListFilters } from './filters'

/** All filters open in a column beside the list. For wide screens; smaller ones use the drawer. */
export function FilterPanel({ filters }: { filters: ListFilters }) {
  return (
    <div className="divide-y divide-line">
      {filters.defs.map((def) => (
        <section key={idOf(def)} className="py-5 first:pt-0">
          <h3 className="mb-2 px-2 text-[0.95rem]">{def.label}</h3>
          <FilterBody def={def} values={filters.values} onChange={filters.apply} />
        </section>
      ))}
    </div>
  )
}
