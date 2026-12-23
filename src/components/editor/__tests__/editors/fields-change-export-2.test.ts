import { eachFieldChangesTheExport, share, withoutGalleryFlag } from './export-kit'

withoutGalleryFlag()
eachFieldChangesTheExport(share(1, 3))
