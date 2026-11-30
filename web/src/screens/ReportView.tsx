import { ArrowLeft, Printer } from 'lucide-react'
import { useRef } from 'react'
import { api } from '../api'
import { ErrorBox, Loading } from '../components/Misc'
import { useLoad } from '../hooks'
import { useT } from '../i18n'

/** The printable report, fetched with the login token and shown in a frame. */
export default function ReportView({ id }: { id: number }) {
  const { t } = useT()
  const { data: html, error, reload } = useLoad(() => api.reportHtml(id), [id])
  const frame = useRef<HTMLIFrameElement>(null)

  return (
    <div className="page wide">
      <div className="page-head">
        <button className="back btn link" onClick={() => window.history.back()}><ArrowLeft size={16} /> {t('back')}</button>
        <button className="btn primary" disabled={!html} onClick={() => frame.current?.contentWindow?.print()}>
          <Printer size={18} /> {t('print')} / PDF
        </button>
      </div>
      {error && <ErrorBox msg={error} retry={reload} />}
      {!html && !error && <Loading rows={8} />}
      {html && <iframe ref={frame} className="report-frame" title={t('rep.title')} srcDoc={html.replace('</head>', '<style>.print{display:none}</style></head>').replace(/ onclick="[^"]*"/g, '')} sandbox="allow-modals allow-same-origin" />}
    </div>
  )
}
