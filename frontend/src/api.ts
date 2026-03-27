import axios from 'axios'

const resolveApiBaseUrl = () => {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim()
  if (configured) {
    return configured.replace(/\/$/, '')
  }

  return 'http://localhost:3001/api/v1'
}

export const API_BASE_URL = resolveApiBaseUrl()
export const SERVER_BASE_URL = API_BASE_URL.replace(/\/api\/v1$/, '')

export const createUploadUrl = (route: string) =>
  `${API_BASE_URL}${route.startsWith('/') ? route : `/${route}`}`

export const toServerUrl = (value?: string | null) => {
  if (!value) return ''
  if (/^https?:\/\//i.test(value)) return value
  return `${SERVER_BASE_URL}${value.startsWith('/') ? value : `/${value}`}`
}

const api = axios.create({ baseURL: API_BASE_URL })

api.interceptors.request.use(cfg => {
  const token = localStorage.getItem('token')
  if (token) cfg.headers.Authorization = `Bearer ${token}`
  return cfg
})

api.interceptors.response.use(
  r => r.data,
  e => Promise.reject(e.response?.data || e)
)

export default api
