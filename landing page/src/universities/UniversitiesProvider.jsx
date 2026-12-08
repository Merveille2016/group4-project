import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { UniversitiesContext } from './UniversitiesContext'
import bundled from '../data/universities'
import {
  allUniversitiesRequest, createUniversityRequest, deleteUniversityRequest, reactivateUniversityRequest,
  suspendUniversityRequest, universitiesRequest, universitiesVersionRequest, updateUniversityRequest,
} from '../api'

// How often an open page checks whether someone changed the schools
const CHECK_EVERY = 10 * 1000

// The site shows the bundled list straight away, then swaps in the list from the
// backend (which the dashboard edits). If the backend can't be reached the bundled
// list stays, so visitors still see something.
//
// The dashboard also loads suspended schools into the same list. Visitors only ever
// get `universities`, which leaves those out.
function UniversitiesProvider({ children }) {
  const [all, setAll] = useState(bundled)
  const [loading, setLoading] = useState(true)
  const [offline, setOffline] = useState(false)
  // The version of the list on screen, and whether it includes suspended schools
  const version = useRef(null)
  const withSuspended = useRef(false)

  const load = useCallback(() => universitiesRequest()
    .then((data) => {
      setAll(data.universities)
      setOffline(false)
      version.current = data.version
    })
    .catch(() => setOffline(true))
    .finally(() => setLoading(false)), [])

  useEffect(() => { load() }, [load])

  const reload = useCallback(() => {
    setLoading(true)
    return load()
  }, [load])

  // For the dashboard: errors (including an expired login) go back to the caller
  const loadAll = useCallback(() => allUniversitiesRequest()
    .then((data) => {
      setAll(data.universities)
      setOffline(false)
      version.current = data.version
      withSuspended.current = true
    }), [])

  // Changes made on the dashboard, by anyone, reach every open page within a
  // few seconds: a small version check, and the full list only when it moved
  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== 'visible') return
      universitiesVersionRequest()
        .then((data) => {
          if (data.version === version.current) return undefined
          return withSuspended.current ? loadAll() : load()
        })
        .catch(() => {})
    }
    const onVisible = () => { if (document.visibilityState === 'visible') check() }
    const timer = setInterval(check, CHECK_EVERY)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load, loadAll])

  const replace = (slug, university) => setAll((list) => list.map((u) => (u.slug === slug ? university : u)))

  const create = useCallback(async (fields) => {
    const { university } = await createUniversityRequest(fields)
    setAll((list) => [...list, university])
    return university
  }, [])

  const update = useCallback(async (slug, fields) => {
    const { university } = await updateUniversityRequest(slug, fields)
    replace(slug, university)
    return university
  }, [])

  const remove = useCallback(async (slug) => {
    await deleteUniversityRequest(slug)
    setAll((list) => list.filter((u) => u.slug !== slug))
  }, [])

  const suspend = useCallback(async (slug, reason) => {
    const { university } = await suspendUniversityRequest(slug, reason)
    replace(slug, university)
    return university
  }, [])

  const reactivate = useCallback(async (slug) => {
    const { university } = await reactivateUniversityRequest(slug)
    replace(slug, university)
    return university
  }, [])

  const value = useMemo(() => {
    const universities = all.filter((u) => !u.suspended)
    return {
      universities,
      allUniversities: all,
      findUniversity: (slug) => universities.find((u) => u.slug === slug),
      loading,
      offline,
      reload,
      loadAll,
      create,
      update,
      remove,
      suspend,
      reactivate,
    }
  }, [all, loading, offline, reload, loadAll, create, update, remove, suspend, reactivate])

  return <UniversitiesContext.Provider value={value}>{children}</UniversitiesContext.Provider>
}

export default UniversitiesProvider
