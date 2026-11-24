export const agreementApi = {
  async reserveNumber(requestId, kind, signal) {
    const response = await fetch('/api/agreements/number', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestId, kind }), signal,
    })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Unable to generate agreement number.')
    return result.data.number
  },
}
