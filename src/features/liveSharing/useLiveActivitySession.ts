import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import type { PersistedState } from '../../domain/models'
import { translate, type Translate } from '../../i18n/localization'
import { getSharedActivitySender, type SharedActivity } from '../sharing/sharedActivity'
import { LiveActivityApiError, type LiveActivityRecord } from './liveActivityApi'
import { iosLive, liveInviteUrl } from './iosLive'
import { createConfiguredLiveActivityClient, type LiveActivityClient } from './liveActivityConfig'
import {
  LIVE_ACTIVITY_POLL_INTERVAL_MS,
  fetchLiveActivityRecord,
  liveActivityPollInterval,
  liveActivityQueryKey,
} from './liveActivityQuery'
import {
  buildLiveActivityUrl,
  clearLiveActivityHash,
  parseLiveActivityHash,
  type LiveActivityCredentials,
} from './liveActivityLink'
import {
  findLiveActivityBookmarkGroupId,
  liveActivityShortcutId,
  useLiveActivityBookmarks,
} from './useLiveActivityBookmarks'
import {
  createLiveActivityMirror,
  findLiveActivityMirrorGroupId,
  useLiveActivityMirrors,
} from './useLiveActivityMirrors'
import { isAgentGuideHash } from '../mcp/agentGuideState'

export type LiveSession = { credentials: LiveActivityCredentials; record: LiveActivityRecord }
export type CreateLiveActivityResult = { ok: true; code: string; url: string } | { ok: false; message: string }
export type LiveActivityConnectionState = 'opening' | 'connected' | 'cached' | 'expired' | 'unavailable'

type UseLiveActivitySessionOptions = {
  initialSelectedGroupId: string | null
  liveActivityClient?: LiveActivityClient | null
  setPersistedState: Dispatch<SetStateAction<PersistedState>>
  t?: Translate
}

const englishT: Translate = (key, variables) => translate('en', key, variables)

function isConnectivityError(error: unknown) {
  return error instanceof LiveActivityApiError
    && ['configuration', 'rate-limit', 'backend', 'network', 'invalid-response'].includes(error.kind)
}

export function liveActivityErrorMessage(error: unknown, t: Translate = englishT) {
  if (error instanceof LiveActivityApiError) {
    if (error.kind === 'conflict') return t('live.conflict')
    if (error.kind === 'not-found') return t('live.notFound')
    if (error.kind === 'rate-limit') return t('live.rateLimit')
    if (error.kind === 'network') return t('live.network')
    if (error.kind === 'invalid-input') return t('live.invalidInput')
    if (error.kind === 'membership-changed') return t('members.changed')
  }
  return t('live.genericError')
}

export function useLiveActivitySession({
  initialSelectedGroupId,
  liveActivityClient,
  setPersistedState,
  t = englishT,
}: UseLiveActivitySessionOptions) {
  const queryClient = useQueryClient()
  const [bookmarks, setBookmarks] = useLiveActivityBookmarks()
  const [mirrors, setMirrors] = useLiveActivityMirrors()
  const [client] = useState(() => liveActivityClient === undefined ? iosLive?.client ?? createConfiguredLiveActivityClient() : liveActivityClient)
  // The #agents guide link is not a Live link, so the last Live activity still reopens under it.
  const noLiveFragment = !window.location.hash || isAgentGuideHash(window.location.hash)
  const bookmarkedCredentialsAtLoad = noLiveFragment && initialSelectedGroupId ? bookmarks[initialSelectedGroupId] ?? null : null
  const [credentials, setCredentials] = useState(() => parseLiveActivityHash(window.location.hash) ?? bookmarkedCredentialsAtLoad)
  const [browserOnline, setBrowserOnline] = useState(() => navigator.onLine)
  const [connectionBlocked, setConnectionBlocked] = useState(false)
  const [liveEnded, setLiveEnded] = useState(false)
  const saveInFlight = useRef(false)
  const rejectedSaveFingerprint = useRef<string | null>(null)
  const polledRevision = useRef<number | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const updateMutation = useMutation({
    mutationFn: ({ activeClient, activeCredentials, expectedRevision, snapshot }: {
      activeClient: LiveActivityClient
      activeCredentials: LiveActivityCredentials
      expectedRevision: number
      snapshot: SharedActivity
    }) => activeClient.update(activeCredentials, snapshot, expectedRevision),
  })

  const createMutation = useMutation({
    mutationFn: ({ activeClient, activity }: { activeClient: LiveActivityClient; activity: SharedActivity }) => activeClient.create(activity),
  })

  const refreshMutation = useMutation({
    mutationFn: ({ activeClient, activeCredentials }: {
      activeClient: LiveActivityClient
      activeCredentials: LiveActivityCredentials
    }) => activeClient.load(activeCredentials),
  })

  const endMutation = useMutation({
    mutationFn: ({ activeClient, activeCredentials }: {
      activeClient: Required<Pick<LiveActivityClient, 'end'>>
      activeCredentials: LiveActivityCredentials
    }) => activeClient.end(activeCredentials),
  })

  const queryKey = credentials ? liveActivityQueryKey(credentials) : ['live-activity', 'inactive'] as const
  const liveQuery = useQuery({
    queryKey,
    enabled: Boolean(client && credentials && browserOnline && !liveEnded && !updateMutation.isPending),
    queryFn: client && credentials
      ? async () => {
          const cachedRecord = queryClient.getQueryData<LiveActivityRecord>(liveActivityQueryKey(credentials))
          const result = await fetchLiveActivityRecord(client, credentials, cachedRecord)
          if (result.changed) polledRevision.current = result.record.revision
          return result.record
        }
      : skipToken,
    refetchInterval: liveActivityPollInterval,
    refetchIntervalInBackground: false,
    refetchOnReconnect: 'always',
    refetchOnWindowFocus: 'always',
    staleTime: LIVE_ACTIVITY_POLL_INTERVAL_MS,
  })
  const session: LiveSession | null = credentials && liveQuery.data
    ? { credentials, record: liveQuery.data }
    : null
  const bookmarkedGroupId = credentials ? findLiveActivityBookmarkGroupId(bookmarks, credentials) : null
  const mirroredGroupId = credentials
    ? bookmarkedGroupId ?? findLiveActivityMirrorGroupId(mirrors, credentials.code)
    : null
  const mirror = mirroredGroupId ? mirrors[mirroredGroupId] ?? null : null

  useEffect(() => {
    if (window.location.hash.startsWith('#share=')) clearLiveActivityHash()
  }, [])

  useEffect(() => {
    if (credentials && !parseLiveActivityHash(window.location.hash)) window.history.replaceState(null, '', buildLiveActivityUrl(credentials))
  }, [credentials])

  useEffect(() => {
    const markOnline = () => setBrowserOnline(true)
    const markOffline = () => setBrowserOnline(false)
    window.addEventListener('online', markOnline)
    window.addEventListener('offline', markOffline)
    return () => {
      window.removeEventListener('online', markOnline)
      window.removeEventListener('offline', markOffline)
    }
  }, [])

  useEffect(() => {
    const syncLiveActivity = () => {
      // Following the #agents guide link opens the guide over the current activity without leaving it.
      if (isAgentGuideHash(window.location.hash)) return
      const nextCredentials = parseLiveActivityHash(window.location.hash)
      if (nextCredentials) queryClient.removeQueries({ queryKey: liveActivityQueryKey(nextCredentials) })
      else if (window.location.hash.startsWith('#share=')) clearLiveActivityHash()
      setCredentials(nextCredentials)
      setConnectionBlocked(false)
      setLiveEnded(false)
      setNotice(null)
    }
    window.addEventListener('hashchange', syncLiveActivity)
    return () => window.removeEventListener('hashchange', syncLiveActivity)
  }, [queryClient])

  useEffect(() => {
    if (!credentials) return
    const refreshOnFocus = () => {
      void queryClient.refetchQueries({ queryKey: liveActivityQueryKey(credentials), type: 'active' })
    }
    window.addEventListener('focus', refreshOnFocus)
    return () => window.removeEventListener('focus', refreshOnFocus)
  }, [credentials, queryClient])

  useEffect(() => {
    if (!credentials || !liveQuery.data) return
    const record = liveQuery.data
    const shortcutGroupId = findLiveActivityBookmarkGroupId(bookmarks, credentials) ?? liveActivityShortcutId(record.code)
    setBookmarks(current => findLiveActivityBookmarkGroupId(current, credentials)
      ? current
      : { ...current, [shortcutGroupId]: credentials })
    setMirrors(current => {
      const nextMirror = createLiveActivityMirror(record)
      const existing = current[shortcutGroupId]
      if (existing?.revision === nextMirror.revision && existing.updatedAt === nextMirror.updatedAt) return current
      return { ...current, [shortcutGroupId]: nextMirror }
    })
    setPersistedState(current => {
      const shortcutGroup = { ...record.snapshot.group, id: shortcutGroupId }
      const hasShortcut = current.groups.some(group => group.id === shortcutGroupId)
      return {
        ...current,
        groups: hasShortcut ? current.groups.map(group => group.id === shortcutGroupId ? shortcutGroup : group) : [...current.groups, shortcutGroup],
        selectedGroupId: shortcutGroupId,
      }
    })
  }, [bookmarks, credentials, liveQuery.data, setBookmarks, setMirrors, setPersistedState])

  useEffect(() => {
    if (!liveQuery.data || polledRevision.current !== liveQuery.data.revision) return
    polledRevision.current = null
    setNotice(t('live.newChanges'))
  }, [liveQuery.data, t])

  const close = () => {
    queryClient.removeQueries({ queryKey })
    clearLiveActivityHash()
    setCredentials(null)
    setConnectionBlocked(false)
    setLiveEnded(false)
    setNotice(null)
  }

  const openBookmarked = (groupId: string) => {
    const bookmarkedCredentials = bookmarks[groupId]
    if (!bookmarkedCredentials) return false
    queryClient.removeQueries({ queryKey: liveActivityQueryKey(bookmarkedCredentials) })
    window.history.replaceState(null, '', buildLiveActivityUrl(bookmarkedCredentials))
    setPersistedState(current => ({ ...current, selectedGroupId: groupId }))
    setCredentials(bookmarkedCredentials)
    setConnectionBlocked(false)
    setLiveEnded(false)
    setNotice(null)
    return true
  }

  const refresh = client && credentials && browserOnline
    ? async () => {
        try {
          const record = await refreshMutation.mutateAsync({ activeClient: client, activeCredentials: credentials })
          queryClient.setQueryData(liveActivityQueryKey(credentials), record)
          setConnectionBlocked(false)
          setLiveEnded(false)
          setNotice(t('live.latestLoaded'))
        } catch (error) {
          if (error instanceof LiveActivityApiError && error.kind === 'not-found' && mirror) {
            setLiveEnded(true)
          } else if (isConnectivityError(error)) {
            setConnectionBlocked(true)
          }
          setNotice(liveActivityErrorMessage(error, t))
        }
      }
    : undefined

  const save = async (snapshot: SharedActivity, successMessage: string, mutationKey: string) => {
    if (saveInFlight.current || !client || !session) return false
    const activeSession = session
    const fingerprint = `${activeSession.credentials.code}:${activeSession.record.revision}:${mutationKey}`
    if (rejectedSaveFingerprint.current === fingerprint) return false
    saveInFlight.current = true
    try {
      await queryClient.cancelQueries({ queryKey: liveActivityQueryKey(activeSession.credentials) })
      polledRevision.current = null
      const record = await updateMutation.mutateAsync({
        activeClient: client,
        activeCredentials: activeSession.credentials,
        expectedRevision: activeSession.record.revision,
        snapshot,
      })
      rejectedSaveFingerprint.current = null
      queryClient.setQueryData(liveActivityQueryKey(activeSession.credentials), record)
      setConnectionBlocked(false)
      setLiveEnded(false)
      setNotice(successMessage)
      return true
    } catch (error) {
      if (error instanceof LiveActivityApiError && (error.kind === 'conflict' || error.kind === 'membership-changed') && error.latestRecord) {
        rejectedSaveFingerprint.current = null
        queryClient.setQueryData(liveActivityQueryKey(activeSession.credentials), error.latestRecord)
        setNotice(t(error.kind === 'membership-changed' ? 'members.changed' : 'live.conflictLoaded'))
      } else {
        if (error instanceof LiveActivityApiError && error.kind === 'not-found' && mirror) {
          setLiveEnded(true)
        } else if (isConnectivityError(error)) {
          setConnectionBlocked(true)
        }
        if (error instanceof LiveActivityApiError && error.kind === 'invalid-input') {
          rejectedSaveFingerprint.current = fingerprint
        }
        setNotice(liveActivityErrorMessage(error, t))
      }
      return false
    } finally {
      saveInFlight.current = false
    }
  }

  const create = async (activity: SharedActivity, groupId: string): Promise<CreateLiveActivityResult> => {
    if (!client) return { ok: false, message: t('live.notConfigured') }
    try {
      const created = await createMutation.mutateAsync({ activeClient: client, activity })
      const nextCredentials = { code: created.code, editToken: created.editToken }
      const url = buildLiveActivityUrl(nextCredentials)
      window.history.replaceState(null, '', url)
      queryClient.setQueryData(liveActivityQueryKey(nextCredentials), created)
      setCredentials(nextCredentials)
      setBookmarks(current => ({ ...current, [groupId]: nextCredentials }))
      setConnectionBlocked(false)
      setLiveEnded(false)
      setNotice(t('live.ready', { code: created.code }))
      return { ok: true, code: created.code, url: liveInviteUrl(nextCredentials) }
    } catch (error) {
      return { ok: false, message: liveActivityErrorMessage(error, t) }
    }
  }

  const activity = session?.record.snapshot ?? mirror?.snapshot ?? null
  const members = activity ? [getSharedActivitySender(activity), ...activity.friends] : []
  const queryEnded = liveQuery.error instanceof LiveActivityApiError
    && liveQuery.error.kind === 'not-found'
    && Boolean(mirror)
  const queryConnectionBlocked = isConnectivityError(liveQuery.error)
  const ended = liveEnded || queryEnded
  const blocked = connectionBlocked || queryConnectionBlocked
  const editable = Boolean(session && browserOnline && !blocked && !ended)
  const endActivity = client?.end
  const end = endActivity && credentials && session && browserOnline && !blocked && !ended
    ? async () => {
        try {
          await queryClient.cancelQueries({ queryKey: liveActivityQueryKey(credentials) })
          await endMutation.mutateAsync({
            activeClient: { end: endActivity },
            activeCredentials: credentials,
          })
          setConnectionBlocked(false)
          setLiveEnded(true)
          setNotice(t('live.endedByUser'))
          return true
        } catch (error) {
          if (error instanceof LiveActivityApiError && error.kind === 'not-found') {
            setLiveEnded(true)
            setNotice(t('live.endedByUser'))
            return true
          } else if (isConnectivityError(error)) {
            setConnectionBlocked(true)
          }
          setNotice(liveActivityErrorMessage(error, t))
          return false
        }
      }
    : undefined
  const connectionState: LiveActivityConnectionState | null = !credentials
    ? null
    : ended && mirror
      ? 'expired'
      : editable
        ? 'connected'
        : mirror
          ? 'cached'
          : client && liveQuery.isPending
            ? 'opening'
            : 'unavailable'
  const displayedNotice = notice
    ?? (!liveQuery.data && liveQuery.error ? liveActivityErrorMessage(liveQuery.error, t) : null)
    ?? (!client && credentials ? t('live.notConfigured') : null)
  const activityCodes = Object.fromEntries(Object.entries(bookmarks).map(([groupId, savedCredentials]) => [groupId, savedCredentials.code]))

  return {
    activity,
    activityCodes,
    bookmarkedGroupId,
    browserOnline,
    clearBookmarks: () => {
      setBookmarks({})
      setMirrors({})
    },
    client,
    close,
    connectionState,
    create,
    credentials,
    displayedNotice,
    editable,
    end,
    loading: Boolean(client && credentials && !session && liveQuery.isPending) || refreshMutation.isPending,
    members,
    mirror,
    mirroredGroupId,
    notice,
    notify: setNotice,
    openBookmarked,
    refresh,
    removeBookmark: (groupId: string) => {
      setBookmarks(current => Object.fromEntries(Object.entries(current).filter(([savedGroupId]) => savedGroupId !== groupId)))
      setMirrors(current => Object.fromEntries(Object.entries(current).filter(([savedGroupId]) => savedGroupId !== groupId)))
    },
    save,
    saving: updateMutation.isPending,
    session,
  }
}
