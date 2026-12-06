// The local three-clip review uses the ordinary Voice Review cards with real game audio.
export const sampleMode = import.meta.env.DEV && new URLSearchParams(location.search).get('samples') === 'abc'
