import { createContext, useContext } from 'react'

export const UniversitiesContext = createContext(null)

// { universities, findUniversity, loading, error, offline, create, update, remove }
export function useUniversities() {
  return useContext(UniversitiesContext)
}
