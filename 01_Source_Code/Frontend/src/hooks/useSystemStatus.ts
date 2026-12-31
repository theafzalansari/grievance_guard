import { useHealthCheck } from './useHealthCheck'

export function useSystemStatus() {
  const health = useHealthCheck()

  const backendConnected = health.state === 'ready'
  const databaseConnected = health.state === 'ready' ? health.data.database.connected : false
  const databaseName = health.state === 'ready' ? health.data.database.database : null
  const databaseError =
    health.state === 'ready'
      ? (health.data.database.error ?? null)
      : health.state === 'error'
        ? health.error
        : null

  return {
    ...health,
    backendConnected,
    databaseConnected,
    databaseName,
    databaseError,
    aiStatus: health.state === 'ready' ? (health.data.ai ?? null) : null,
  }
}
