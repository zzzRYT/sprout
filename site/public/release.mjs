export async function latest(request = fetch) {
  const unavailable = { status: '버전을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.' }
  try {
    const response = await request('https://api.github.com/repos/zzzRYT/sprout/releases/latest', {
      signal: AbortSignal.timeout(10000),
    })
    if (response.status === 404) return { status: '첫 정식 출시를 준비하고 있어요.' }
    if (!response.ok) return unavailable
    const { draft, prerelease, tag_name: tag, assets, body } = await response.json()
    if (draft !== false || prerelease !== false || typeof tag !== 'string' ||
        !tag.trim() || tag === '.' || tag === '..' || !Array.isArray(assets)) return unavailable

    const zip = 'Sprout-macOS.zip'
    const uploaded = name => assets.some(asset =>
      asset.name === name && asset.state === 'uploaded' && asset.size > 0)
    if (!uploaded(zip) || !uploaded('appcast.xml')) {
      return { status: '출시 파일을 준비하고 있어요. 잠시 후 다시 확인해 주세요.' }
    }
    return {
      status: tag + ' · macOS 13 이상',
      url: 'https://github.com/zzzRYT/sprout/releases/download/' + encodeURIComponent(tag) + '/' + zip,
      notes: typeof body === 'string' && body.trim() ? body : '등록된 변경 사항이 없어요.',
    }
  } catch {
    return unavailable
  }
}
