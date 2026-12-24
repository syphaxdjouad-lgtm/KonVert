import { eachFieldChangesTheExport, share, withoutGalleryFlag } from './export-kit'

withoutGalleryFlag()
eachFieldChangesTheExport(share(0, 3))
