import { activeMemberCount } from '../domain/memberRemoval'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import {
  ChevronRight,
  Github,
  Link2,
  Menu,
  MessageSquareText,
  Plus,
  Search,
  Settings,
  Sparkles,
  SquareTerminal,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { activityCurrency } from '../domain/currency'
import { formatInView } from '../domain/exchange'
import { money } from '../domain/expenses'
import type { ActivityGroup, Member } from '../domain/models'
import type { ShownBalance } from '../domain/viewAmounts'
import { useLocalization } from '../i18n/LocalizationContext'
import { canOfferLive } from '../features/liveSharing/iosLive'
import { isIosApp } from '../pwa/displayMode'
import { AboutTally } from './AboutTally'
import { Button, IconButton } from './Button'
import { ExperimentalTag } from './ExperimentalTag'
import { PAGE_SWIPE_QUERY, trackTouchDrag, type Drag, type DragDirection } from './touchDrag'

const EMPTY_LIVE_ACTIVITY_CODES: Record<string, string> = {}
const EMPTY_ACTIVITY_BALANCES: Record<string, number> = {}
const EMPTY_SHOWN_BALANCES: Record<string, ShownBalance> = {}

export function Avatar({ member, size = 'md' }: { member: Member; size?: 'sm' | 'md' | 'lg' }) {
  return <span className={`avatar avatar--${size}`} style={{ background: member.color }}>{member.initials}</span>
}

export function Sidebar({ groups, selectedId, liveActivityCodes = EMPTY_LIVE_ACTIVITY_CODES, activityBalances = EMPTY_ACTIVITY_BALANCES, shownBalances = EMPTY_SHOWN_BALANCES, open, onOpenChange, onSelect, onCreate, onJoin, onShowChangelog, onSendFeedback, onShowAgentGuide, onDelete, onReset, hasUnreadChangelog = false }: {
  groups: ActivityGroup[]
  selectedId: string | null
  liveActivityCodes?: Record<string, string>
  /** The viewer's balance in each local activity that has spending. */
  activityBalances?: Record<string, number>
  /** The same balance in the currency the viewer chose to see, for activities where they chose one. */
  shownBalances?: Record<string, ShownBalance>
  /** Lets the page open the mobile activity list; uncontrolled when omitted. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  onSelect: (id: string) => void
  onCreate: () => void
  onJoin: () => void
  onShowChangelog: () => void
  onSendFeedback: () => void
  onShowAgentGuide: () => void
  onDelete: (group: ActivityGroup) => void
  onReset: () => void
  hasUnreadChangelog?: boolean
}) {
  const [internalOpen, setInternalOpen] = useState(false)
  const mobileOpen = open ?? internalOpen
  const setMobileOpen = onOpenChange ?? setInternalOpen
  const drawer = useRef<HTMLElement>(null)
  /** How much of the list a finger has pulled on screen, from 0 to 1. */
  const [pulled, setPulled] = useState<number | null>(null)
  const claimSwipe = useEffectEvent((direction: DragDirection): Drag | null => {
    const opening = direction === 1
    if (opening === mobileOpen || !window.matchMedia(PAGE_SWIPE_QUERY).matches) return null
    const travel = drawer.current!.offsetWidth
    return {
      travel,
      onMove: distance => setPulled(opening ? distance / travel : 1 - distance / travel),
      onEnd: finished => {
        setPulled(null)
        if (finished) setMobileOpen(opening)
      },
    }
  })
  useEffect(() => trackTouchDrag(document, { axis: 'x', claim: direction => claimSwipe(direction) }), [])
  const { locale, t } = useLocalization()
  const balanceDetail = (group: ActivityGroup, mainBalance: number) => {
    const shown = shownBalances[group.id]
    const balance = shown?.amount ?? mainBalance
    if (balance === 0) return <small>{t('nav.settled')}</small>
    const amount = shown ? formatInView(balance, shown.view, locale) : money(balance, activityCurrency(group), locale)
    return balance > 0
      ? <small className="nav-balance nav-balance--owed">{t('nav.youAreOwed', { amount })}</small>
      : <small className="nav-balance nav-balance--owe">{t('nav.youOwe', { amount })}</small>
  }

  return (
    <>
      <IconButton className="mobile-menu" label={t('nav.open')} onClick={() => setMobileOpen(true)}><Menu /></IconButton>
      <aside
        ref={drawer}
        className={`sidebar ${mobileOpen ? 'sidebar--open' : ''}`}
        style={pulled === null ? undefined : { transform: `translateX(${(pulled - 1) * 100}%)`, transition: 'none' }}
      >
        <div className="sidebar-top">
          <div className="brand">Tally<span>.</span></div>
          <IconButton className="sidebar-close" label={t('nav.close')} onClick={() => setMobileOpen(false)}><X /></IconButton>
        </div>
        <div className="sidebar-actions">
          <Button variant="primary" className="add-button" onClick={() => { onCreate(); setMobileOpen(false) }}><Plus size={20} />{t('nav.newActivity')}</Button>
          {canOfferLive() && <Button className="join-button" onClick={() => { onJoin(); setMobileOpen(false) }}><Link2 size={17} />{t('nav.joinActivity')}</Button>}
        </div>
        <div className="group-section">
          <p className="section-label">{t('nav.yourActivities')}</p>
          {groups.length ? groups.map(group => (
            <div key={group.id} className={`group-row ${group.id === selectedId ? 'is-selected' : ''}`}>
              <button className="group-select" aria-label={t('nav.openActivity', { name: group.name })} onClick={() => { onSelect(group.id); setMobileOpen(false) }}>
                <span className="group-icon green">{group.emoji}</span>
                <span><b>{group.name}</b>{liveActivityCodes[group.id]
                  ? <small>{t('nav.liveCode', { code: liveActivityCodes[group.id] })}</small>
                  : group.id in activityBalances ? balanceDetail(group, activityBalances[group.id])
                  : <small>{t('nav.memberCount', { count: activeMemberCount(group), unit: t(activeMemberCount(group) === 1 ? 'common.person' : 'common.people') })}</small>}</span>
                <ChevronRight size={15} />
              </button>
              <IconButton className="group-delete" tone="danger" label={t('nav.deleteActivity', { name: group.name })} title={t('nav.deleteActivityTitle')} onClick={() => onDelete(group)}><Trash2 size={15} /></IconButton>
            </div>
          )) : <p className="sidebar-empty">{t('nav.noActivities')}</p>}
        </div>
        <div className="sidebar-footer">
          <button className="source-link changelog-link" onClick={() => { onShowChangelog(); setMobileOpen(false) }}>
            <Sparkles size={16} />{t('nav.whatsNew')}
            {hasUnreadChangelog ? <span className="changelog-unread" aria-label={t('nav.newUpdates')} /> : null}
          </button>
          {!isIosApp() && <>
            <button className="source-link feedback-link" onClick={() => { onSendFeedback(); setMobileOpen(false) }}>
              <MessageSquareText size={16} />{t('nav.sendFeedback')}
            </button>
            <button className="source-link agent-guide-link" onClick={() => { onShowAgentGuide(); setMobileOpen(false) }}>
              <SquareTerminal size={16} /><span className="source-link-label">{t('nav.useWithAgents')}<ExperimentalTag /></span>
            </button>
          </>}
          <a className="source-link" href="https://github.com/PengfanZ/splitbill" target="_blank" rel="noreferrer"><Github size={16} />{t('nav.sourceCode')}</a>
          {groups.length ? <button className="reset-button" onClick={onReset}>{t('nav.resetData')}</button> : null}
        </div>
      </aside>
      {mobileOpen || pulled !== null ? (
        <button
          className="backdrop"
          aria-label={t('nav.close')}
          style={pulled === null ? undefined : { opacity: pulled, transition: 'none' }}
          onClick={() => setMobileOpen(false)}
        />
      ) : null}
    </>
  )
}

export function Topbar({ query, setQuery, onSettings, activityName, activityDetail, activityEmoji }: {
  query: string
  setQuery: (value: string) => void
  onSettings?: () => void
  activityName?: string
  activityDetail?: string
  activityEmoji?: string
}) {
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  const { t } = useLocalization()
  return (
    <header className="topbar">
      {activityName ? <div className={`topbar-context${mobileSearchOpen ? ' topbar-context--hidden' : ''}`}><span>{activityEmoji}</span><div><b>{activityName}</b>{activityDetail ? <small>{activityDetail}</small> : null}</div></div> : null}
      <div className={`search-box${mobileSearchOpen ? ' search-box--mobile-open' : ''}`}><Search size={18} /><input aria-label={t('topbar.searchLabel')} placeholder={t('topbar.searchPlaceholder')} value={query} onChange={event => setQuery(event.target.value)} />{query || mobileSearchOpen ? <button onClick={() => { setQuery(''); setMobileSearchOpen(false) }} aria-label={query ? t('topbar.clearSearch') : t('topbar.closeSearch')}><X size={16} /></button> : null}</div>
      <IconButton className="mobile-search-toggle" label={t('topbar.openSearch')} onClick={() => setMobileSearchOpen(true)}><Search size={20} /></IconButton>
      <IconButton label={t('topbar.settings')} onClick={onSettings}><Settings size={20} /></IconButton>
    </header>
  )
}

export function FreshStart({ onCreate, onJoin }: { onCreate: () => void; onJoin: () => void }) {
  const { t } = useLocalization()
  return (
    <main className="fresh-start">
      <div className="fresh-hero">
        <div className="fresh-illustration"><span><Users size={32} /></span><i /><i /><i /></div>
        <p className="fresh-kicker">{t('fresh.kicker')}</p>
        <h1>{t('fresh.title')}</h1>
        <p>{t('fresh.description')}</p>
        <div className="fresh-actions">
          <Button variant="primary" className="fresh-button" onClick={onCreate}><Plus size={18} />{t('fresh.create')}</Button>
          {canOfferLive() && <Button className="fresh-button" onClick={onJoin}><Link2 size={17} />{t('fresh.join')}</Button>}
        </div>
        <div className="fresh-steps"><span><b>1</b>{t('fresh.stepName')}</span><span><b>2</b>{t('fresh.stepFriends')}</span><span><b>3</b>{t('fresh.stepSplit')}</span></div>
      </div>
      {!isIosApp() && <AboutTally />}
    </main>
  )
}
