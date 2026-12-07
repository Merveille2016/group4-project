import { useCallback, useEffect, useMemo, useState } from 'react'
import { UniversitiesContext } from './UniversitiesContext'
import bundled from '../data/universities'
import {
  createUniversityRequest, deleteUniversityRequest, universitiesRequest, updateUniversityRequest,
} from '../api'

// The site shows the bundled list straight away, then swaps in the list from the
// backend (which the dashboard edits). If the backend can't be reached the bundled
// list stays, so visitors still see something.
function UniversitiesProvider({ children }) {
  const [universities, setUniversities] = useState(bundled)
  const [loading, setLoading] = useState(true)
  const [offline, setOffline] = useState(false)

  const load = useCallback(() => universitiesRequest()
    .then((data) => {
      setUniversities(data.universities)
      setOffline(false)
    })
    .catch(() => setOffline(true))
    .finally(() => setLoading(false)), [])

  useEffect(() => { load() }, [load])

  const reload = useCallback(() => {
    setLoading(true)
    return load()
  }, [load])

  const create = useCallback(async (fields) => {
    const { university } = await createUniversityRequest(fields)
    setUniversities((list) => [...list, university])
    return university
  }, [])

  const update = useCallback(async (slug, fields) => {
    const { university } = await updateUniversityRequest(slug, fields)
    setUniversities((list) => list.map((u) => (u.slug === slug ? university : u)))
    return university
  }, [])

  const remove = useCallback(async (slug) => {
    await deleteUniversityRequest(slug)
    setUniversities((list) => list.filter((u) => u.slug !== slug))
  }, [])

  const value = useMemo(() => ({
    universities,
    findUniversity: (slug) => universities.find((u) => u.slug === slug),
    loading,
    offline,
    reload,
    create,
    update,
    remove,
  }), [universities, loading, offline, reload, create, update, remove])

  return <UniversitiesContext.Provider value={value}>{children}</UniversitiesContext.Provider>
}

export default UniversitiesProvider
