export function isPublicationSchedulingEnabled() {
  return process.env.SCHOOL_PUBLICATION_SCHEDULING === 'true'
}
