// Used only by CI on a freshly installed simulator. Verify the file created by
// the real plugin before giving the next launch a recognizable synthetic trip.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CHANGELOG_SEEN_STORAGE_KEY, LATEST_CHANGELOG_ID } from '../src/features/changelog/changelog.ts'

const path = join(process.argv[2], 'Library', 'Application Support', 'Tally-v1.json')
const snapshot = JSON.parse(readFileSync(path, 'utf8'))
assert.equal(snapshot.version, 1)
assert.ok(snapshot.revision > 0)
assert.equal(snapshot.values['tally:identity:v1'], undefined)
assert.equal(JSON.parse(snapshot.values['tally:frontend:v2']).groups.length, 0)
snapshot.revision++
snapshot.values[CHANGELOG_SEEN_STORAGE_KEY] = LATEST_CHANGELOG_ID
snapshot.values['tally:identity:v1'] = JSON.stringify({ id: 'me', name: 'Alex', initials: 'A', color: '#ead1b9' })
snapshot.values['tally:frontend:v2'] = JSON.stringify({
  groups: [{ id: 'trip', name: 'Weekend', emoji: '✦', memberIds: ['me', 'maya'] }],
  friends: [{ id: 'maya', name: 'Maya', initials: 'M', color: '#d6e6de' }],
  expenses: [{
    id: 'meal', groupId: 'trip', title: 'Dinner', amount: 42, payerId: 'me',
    splitMethod: 'equal', shares: { me: 21, maya: 21 }, createdAt: '2026-12-31T12:00:00.000Z',
  }],
  selectedGroupId: 'trip',
})
writeFileSync(path, JSON.stringify(snapshot))
