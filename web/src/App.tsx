import type { ReactNode } from 'react'
import { useAuth } from './auth'
import Layout from './components/Layout'
import { Loading } from './components/Misc'
import { useRoute } from './hooks'
import AnalyticsPage from './screens/Analytics'
import Claims from './screens/Claims'
import HouseholdPage from './screens/Household'
import Login from './screens/Login'
import PatientProfile from './screens/PatientProfile'
import Patients from './screens/Patients'
import Records from './screens/Records'
import ReportView from './screens/ReportView'
import Review from './screens/Review'
import Today from './screens/Today'
import VisitRun from './screens/VisitRun'
import VisitStart from './screens/VisitStart'

export default function App() {
  const { user, ready } = useAuth()
  const { path, params } = useRoute()
  if (!ready) return <Loading rows={4} />
  if (!user) return <Login />

  let m: RegExpMatchArray | null
  let page: ReactNode
  if ((m = path.match(/^\/patients\/(\d+)$/))) page = <PatientProfile key={m[1]} id={Number(m[1])} />
  else if (path === '/patients') page = <Patients key={params.get('risk') ?? ''} initialRisk={params.get('risk') ?? ''} />
  else if ((m = path.match(/^\/household\/(\d+)$/))) page = <HouseholdPage id={Number(m[1])} />
  else if ((m = path.match(/^\/visit\/(\d+)\/start$/))) page = <VisitStart id={Number(m[1])} />
  else if ((m = path.match(/^\/visit\/(\d+)\/run$/)))
    page = <VisitRun key={`${m[1]}-${params.get('ask')}`} id={Number(m[1])} askOnly={params.get('ask') === '1'} />
  else if ((m = path.match(/^\/visit\/(\d+)\/review$/))) page = <Review id={Number(m[1])} />
  else if ((m = path.match(/^\/visit\/(\d+)\/report$/))) page = <ReportView id={Number(m[1])} />
  else if (path === '/records') page = <Records />
  else if (path === '/analytics') page = <AnalyticsPage />
  else if (path === '/claims') page = <Claims />
  else page = <Today />

  return <Layout path={path}>{page}</Layout>
}
