import { useEffect, useState } from 'react'
import { AuthContext } from './AuthContext'
import { accountApi } from '../api/accountApi'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    accountApi.me().then(setUser).catch(() => setUser(null)).finally(() => setLoading(false))
  }, [])
  const userId = user?.id
  useEffect(() => {
    if (!userId) return
    let active = true
    let refreshing = false
    const refresh = () => {
      if (refreshing) return
      refreshing = true
      accountApi.me()
        .then((current) => { if (active) setUser((previous) => previous?.id === userId ? current : previous) })
        .catch((error) => {
          if (active && error.status === 401) setUser((previous) => previous?.id === userId ? null : previous)
        })
        .finally(() => { refreshing = false })
    }
    window.addEventListener('focus', refresh)
    return () => { active = false; window.removeEventListener('focus', refresh) }
  }, [userId])
  const logout = async () => { await accountApi.logout(); setUser(null) }
  return <AuthContext.Provider value={{ user, setUser, loading, logout }}>{children}</AuthContext.Provider>
}
