import { useEffect, useState } from 'react'
import { AuthContext } from './AuthContext'
import { accountApi } from '../api/accountApi'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    accountApi.me().then(setUser).catch(() => setUser(null)).finally(() => setLoading(false))
  }, [])
  const logout = async () => { await accountApi.logout(); setUser(null) }
  return <AuthContext.Provider value={{ user, setUser, loading, logout }}>{children}</AuthContext.Provider>
}
