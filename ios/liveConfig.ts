// Only the iOS build reads these explicit values. Never expose an ambient .env
// or the rest of process.env to the web view.
export function liveConfig(env: NodeJS.ProcessEnv) {
  const supabaseUrl = env.TALLY_IOS_SUPABASE_URL?.trim()
  const publishableKey = env.TALLY_IOS_SUPABASE_PUBLISHABLE_KEY?.trim()
  const inviteBase = env.TALLY_IOS_INVITE_BASE?.trim()
  const aiEnabled = env.TALLY_IOS_AI_EXPENSE_ENABLED === 'true'
  const receiptEnabled = env.TALLY_IOS_RECEIPT_SPLIT_ENABLED === 'true'
  if (!supabaseUrl && !publishableKey && !inviteBase && !aiEnabled && !receiptEnabled) return null
  if (!supabaseUrl || !publishableKey || !inviteBase) throw new Error('Set all three iOS Live settings together')
  if (!/^https:\/\/[a-z0-9.-]+\/?$/.test(supabaseUrl)
      || !/^https:\/\/[a-z0-9.-]+\/(?:[a-zA-Z0-9_-]+\/)*$/.test(inviteBase)
      || !publishableKey.startsWith('sb_publishable_')) {
    throw new Error('iOS Live requires an HTTPS project origin, a publishable key and an HTTPS app directory')
  }
  return { supabaseUrl: new URL(supabaseUrl).origin, publishableKey, inviteBase: new URL(inviteBase).href, aiEnabled, receiptEnabled }
}
