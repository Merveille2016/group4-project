import { createContext, useContext } from 'react'

export const UniversitiesContext = createContext(null)

// universities: what visitors see (no suspended schools)
// allUniversities: everything, for the dashboard (call loadAll first)
// { universities, allUniversities, findUniversity, loading, offline, reload, loadAll,
//   create, update, remove, suspend, reactivate }
export function useUniversities() {
  return useContext(UniversitiesContext)
}
