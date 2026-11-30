import type {
  Analytics, Answers, AnswerResp, ChunkResp, ClaimsResp, EvidenceMap, Health, HouseholdDetail,
  HouseholdListItem, PatientDetail, PatientSummary, RecordsResp, TodayResp, User, VisitDetail,
} from './types'

const TOKEN_KEY = 'asha.token'

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

async function request(method: string, path: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = {}
  const token = tokenStore.get()
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  let r: Response
  try {
    r = await fetch(`/api${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined })
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check the internet connection.')
  }
  if (!r.ok) {
    let msg = `Error ${r.status}`
    try {
      const j = await r.json()
      if (j.detail) msg = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail)
    } catch {
      /* not JSON */
    }
    if (r.status === 401 && path !== '/auth/login') window.dispatchEvent(new Event('auth:expired'))
    throw new ApiError(r.status, msg)
  }
  return r
}

async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  return (await request(method, path, body)).json() as Promise<T>
}

const qs = (params: Record<string, string | number | boolean | undefined | null>) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '' && v !== false) p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

export interface SaveBody {
  answers: Answers
  evidence: EvidenceMap
  extra_notes: string[]
}

export interface MemberBody {
  kind: 'woman' | 'child'
  name: string
  phone?: string
  dob?: string
  lmp?: string
  mother_id?: number
}

export const api = {
  login: (code: string, pin: string) => req<{ token: string; user: User }>('POST', '/auth/login', { code, pin }),
  me: () => req<User>('GET', '/auth/me'),
  logout: () => req<{ ok: boolean }>('POST', '/auth/logout'),
  demoAccounts: () =>
    req<{ demo: boolean; accounts: { code: string; pin: string; name: string; village: string }[] }>('GET', '/auth/demo'),

  health: () => req<Health>('GET', '/health'),
  today: () => req<TodayResp>('GET', '/today'),
  households: () => req<HouseholdListItem[]>('GET', '/households'),
  household: (id: number) => req<HouseholdDetail>('GET', `/households/${id}`),
  createHousehold: (body: { head_name: string; village?: string; phone?: string }) =>
    req<HouseholdListItem>('POST', '/households', body),
  addMember: (householdId: number, body: MemberBody) =>
    req<PatientSummary & { visits_scheduled: number }>('POST', `/households/${householdId}/members`, body),

  patients: (params: { q?: string; kind?: string; risk?: string } = {}) =>
    req<{ items: PatientSummary[] }>('GET', `/patients${qs(params)}`),
  patient: (id: number) => req<PatientDetail>('GET', `/patients/${id}`),
  updatePatient: (id: number, body: { name?: string; phone?: string | null; dob?: string; lmp?: string }) =>
    req<PatientSummary>('PATCH', `/patients/${id}`, body),
  updateCard: (id: number, body: { notes: string[]; blood_group?: string | null }) =>
    req<{ notes: string[]; blood_group?: string }>('PUT', `/patients/${id}/emergency-card`, body),

  visit: (id: number) => req<VisitDetail>('GET', `/visits/${id}`),
  start: (id: number, body: { mode: 'guided' | 'listen'; consent?: boolean; consent_text?: string }) =>
    req<VisitDetail>('POST', `/visits/${id}/start`, body),
  answer: (id: number, body: { field: string; text?: string; alternatives?: string[]; value?: unknown }) =>
    req<AnswerResp>('POST', `/visits/${id}/answer`, body),
  chunk: (id: number, text: string) => req<ChunkResp>('POST', `/visits/${id}/chunk`, { text }),
  save: (id: number, body: SaveBody) => req<VisitDetail>('PUT', `/visits/${id}/answers`, body),
  complete: (id: number, body: SaveBody) => req<VisitDetail>('POST', `/visits/${id}/complete`, body),
  reportHtml: async (id: number) => (await request('GET', `/visits/${id}/report`)).text(),

  templates: () => req<{ id: string; version: number; title: import('./types').I18n; subject: string }[]>('GET', '/templates'),
  records: (params: { q?: string; template?: string; month?: string; alerts?: boolean; page?: number }) =>
    req<RecordsResp>('GET', `/records${qs(params)}`),
  analytics: () => req<Analytics>('GET', '/analytics'),
  claims: (month: string) => req<ClaimsResp>('GET', `/claims${qs({ month })}`),
  reset: () => req<{ ok: boolean }>('POST', '/demo/reset'),
}
