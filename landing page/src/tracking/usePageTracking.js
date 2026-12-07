import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { installTracking, startPage } from './tracker'

// Records time spent on each page and the sections inside it
export default function usePageTracking() {
  const { pathname } = useLocation()

  useEffect(() => {
    installTracking()
  }, [])

  // Runs after the page has rendered, so its sections are in the DOM
  useEffect(() => {
    startPage(pathname)
  }, [pathname])
}
