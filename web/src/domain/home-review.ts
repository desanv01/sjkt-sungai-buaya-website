/** Two independently versioned sources contribute to a single public Home. */
export type HomeSource = 'board' | 'page'
export type HomeView = HomeSource | 'both' | 'live'
export type HomeReview = {
  record: number
  board: number
  page: number
  liveBoard: number
  livePage: number
  boardOwner: string | null
  pageOwner: string | null
}
export function homeView(value: unknown): HomeView | undefined {
  if (value === 'both' || value === 'page' || value === 'board' || value === 'live') return value
}
export function homeVersions(home: HomeReview, view: HomeView) {
  return {
    board: view === 'both' || view === 'board' ? home.board : home.liveBoard,
    page: view === 'both' || view === 'page' ? home.page : home.livePage,
  }
}
export function homeStamp(home: HomeReview) {
  return [home.record,home.board,home.liveBoard,home.page,home.livePage].join('.')
}
// The action already checks its own revision, including an intervening submit.
// Bind it to the other source's saved and published versions as reviewed.
export function companionStamp(home: HomeReview, source: HomeSource) {
  return source === 'board' ? [home.record,home.page,home.livePage].join('.')
    : [home.record,home.board,home.liveBoard].join('.')
}
export function reviewedHome(home: HomeReview, source: HomeSource, revision: number, stamp: unknown) {
  return revision === home[source] && companionStamp(home,source) === stamp
}
