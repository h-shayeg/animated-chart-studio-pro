import { useLocation } from 'react-router'

// Shows the address the router is at, so a test can see where a page sent the user.
export function TestLocation() {
  const location = useLocation()
  return <p data-testid="location">{location.pathname + location.search}</p>
}
