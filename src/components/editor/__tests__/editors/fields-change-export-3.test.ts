import { eachFieldChangesTheExport, share, withoutGalleryFlag } from './export-kit'

withoutGalleryFlag()
eachFieldChangesTheExport(share(2, 3))
