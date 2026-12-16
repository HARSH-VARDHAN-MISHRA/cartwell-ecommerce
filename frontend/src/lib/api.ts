import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { useAuth } from '../stores/auth'
import { urls } from './endpoints'
import type { Session } from './types'

export const api = axios.create({ timeout: 30_000, paramsSerializer: { indexes: null } })

api.interceptors.request.use((config) => {
  const { access } = useAuth.getState()
  if (access) config.headers.Authorization = `Bearer ${access}`
  return config
})

// Ten requests can meet an expired token at once. They all wait for this one refresh.
let refreshing: Promise<string> | null = null

export function refreshSession() {
  refreshing ??= axios
    .post<Session>(urls.refresh)
    .then(({ data }) => {
      useAuth.getState().signIn(data)
      return data.access
    })
    .catch((error) => {
      // Only a clear "no" signs the person out. A lost connection does not.
      if (axios.isAxiosError(error) && error.response?.status === 401) useAuth.getState().signOut()
      throw error
    })
    .finally(() => {
      refreshing = null
    })
  return refreshing
}

type Retried = InternalAxiosRequestConfig & { retried?: boolean }

api.interceptors.response.use(undefined, async (error: AxiosError) => {
  const request = error.config as Retried | undefined
  if (error.response?.status !== 401 || !request || request.retried || !useAuth.getState().access) throw error
  request.retried = true
  await refreshSession()
  return api(request)
})

type ErrorBody = { message?: string; errors?: Record<string, string[]>; retry_after?: number }

const bodyOf = (error: unknown) =>
  axios.isAxiosError<ErrorBody>(error) && typeof error.response?.data === 'object' ? error.response.data : undefined

export function messageOf(error: unknown) {
  return bodyOf(error)?.message ?? 'We could not reach the shop. Check your connection and try again.'
}
export const fieldErrorsOf = (error: unknown) => bodyOf(error)?.errors ?? {}
export const statusOf = (error: unknown) => (axios.isAxiosError(error) ? error.response?.status : undefined)
export const waitOf = (error: unknown) => bodyOf(error)?.retry_after

type Asked = { params?: object; signal?: AbortSignal }
/** React Query passes `signal`. It stops a request nobody waits for any more, such as the previous search. */
export const get = <T,>(url: string, { params, signal }: Asked = {}) => api.get<T>(url, { params, signal }).then(({ data }) => data)
export const post = <T,>(url: string, body?: object) => api.post<T>(url, body).then(({ data }) => data)
export const patch = <T,>(url: string, body: object) => api.patch<T>(url, body).then(({ data }) => data)
export const put = <T,>(url: string, body: object) => api.put<T>(url, body).then(({ data }) => data)
export const remove = <T,>(url: string) => api.delete<T>(url).then(({ data }) => data)
