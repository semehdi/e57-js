import { E57 } from "./e57_init.js"
import { keepAlive } from "./utils.js"

import path from "path"
import fs from "fs"

// Adds get(i) (builds a `{ cartesianX, ... }` object for point `i`) and delete() (frees the WASM memory
// right away instead of waiting for the GC) to the typed arrays returned by ReadScan.
function withGet(arrays) {
    const fields = Object.keys(arrays).filter((name) => ArrayBuffer.isView(arrays[name]))
    arrays.get = (i) => {
        const pt = {}
        for (const name of fields) pt[name] = arrays[name][i]
        return pt
    }
    arrays.delete = () => { for (const name of fields) arrays[name].free() }
    arrays.size = () => arrays.count
    return arrays
}

/**
 * Represents a single 3D scan inside an E57 file.
 *
 * Obtained via `E57Reader.GetScan(scanIdx)` — do not construct directly.
 */
export class E57ReaderScan {
    /**
     * @param {object} e57Reader - The raw Emscripten `E57Reader` instance.
     * @param {number} scanIdx   - Zero-based index of this scan inside the file.
     */
    constructor(e57Reader, scanIdx)
    {
        this.e57Reader = e57Reader;
        this.scanIdx = scanIdx;
        this._header = null;
    }

    /**
     * Returns the `Data3D` header for this scan, fetching and caching it on first call.
     *
     * @returns {object} `Data3D` struct from libE57Format.
     */
    GetHeader()
    {
        if (!this._header)
            this._header = this.e57Reader.GetData3DHeader(this.scanIdx);
        return this._header;
    }

    Destroy()
    {
        if (this._header)
            this._header.delete();
    }

    /**
     * Reads all points in this scan.
     *
     * @returns {Promise<{count: number, get: function(number): object, [field: string]: TypedArray}>} Resolves with one typed array per point field.
     */
    ReadScan(transform = true)
    {
        return this.ReadPoints(Number(this.GetHeader().pointCount), transform);
    }

    /**
     * Reads all points in this scan synchronously. Blocks until complete.
     *
     * @returns {{count: number, get: function(number): object, [field: string]: TypedArray}}
     */
    ReadScanSync(transform = true)
    {
        const scanPtsCount = Number(this.GetHeader().pointCount);
        return this.ReadPointsSync(scanPtsCount, transform);
    }

    /**
     * Reads up to `ptsCount` points starting from the current read position.
     *
     * Resolves with `{ count, get(i), cartesianX, cartesianY, ..., colorRed, timeStamp, ... }`:
     * one typed array per field present in the scan, named like the `Point` fields.
     * Arrays view WASM memory and are freed on GC or via `.free()`.
     *
     * @param {number} ptsCount - Maximum number of points to read.
     * @returns {Promise<{count: number, get: function(number): object, [field: string]: TypedArray}>}
     */
    ReadPoints(ptsCount, transform = true)
    {
        return keepAlive(this.e57Reader.ReadScan(this.scanIdx, ptsCount, transform)).then(withGet);
    }

    /**
     * Reads up to `ptsCount` points synchronously. Blocks until complete.
     *
     * @param {number} ptsCount - Maximum number of points to read.
     * @returns {{count: number, get: function(number): object, [field: string]: TypedArray}}
     */
    ReadPointsSync(ptsCount, transform = true)
    {
        return withGet(this.e57Reader.ReadScanSync(this.scanIdx, ptsCount, transform));
    }

    /**
     * Iterates through the scan in fixed-size chunks.
     *
     * With a `callback`: invokes it sequentially for each chunk and resolves
     * with `undefined` when all chunks are processed.
     *
     * Without a `callback`: collects every chunk and resolves with an array
     * of chunks (one typed-arrays object per chunk).
     *
     * @param {number}   chunkSize - Number of points per chunk.
     * @param {function({count: number, get: function(number): object, [field: string]: TypedArray}): Promise<void>|void} [callback] - Called once per chunk.
     * @returns {Promise<void|{count: number, get: function(number): object, [field: string]: TypedArray}[]>}
     *
     * @example
     * // streaming
     * await scan.ScanPoints(1000, (points) => {
     *     console.log(`Received ${points.count} points`);
     * });
     *
     * // collect all chunks
     * const chunks = await scan.ScanPoints(1000);
     */
    ScanPoints(chunkSize, callback, transform = true)
    {
        if (!(chunkSize > 0))
            throw new RangeError(`ScanPoints: chunkSize must be > 0 (got ${chunkSize})`);

        const scanPtsCount = Number(this.GetHeader().pointCount);
        const chunks = Math.ceil(scanPtsCount / chunkSize);

        if (callback) {
            for (let iChunk = 0; iChunk < chunks; iChunk++) {
                const chunk = this.ReadPointsSync(chunkSize, transform);
                try {
                    callback(chunk);
                } finally {
                    chunk.delete();
                }
            }
            return;
        }

        const results = [];
        for (let iChunk = 0; iChunk < chunks; iChunk++)
            results.push(this.ReadPointsSync(chunkSize, transform));
        return results;
    }

}

/**
 * Represents a 2D image (camera image) embedded in an E57 file.
 *
 * Obtained via `E57Reader.GetImage(imageIdx)` — do not construct directly.
 */
export class E57ReaderImage
{
    /**
     * @param {object} e57Reader  - The raw Emscripten `E57Reader` instance.
     * @param {number} imageIdx   - Zero-based index of this image inside the file.
     */
    constructor(e57Reader, imageIdx)
    {
        this._e57Reader = e57Reader;
        this._imageIdx = imageIdx;
        this._header = null;
    }

    /**
     * Returns the `ImageHeader` for this image, fetching and caching it on first call.
     *
     * @returns {object} `ImageHeader` struct from libE57Format.
     */
    GetHeader()
    {
        if (!this._header)
            this._header = this._e57Reader.GetImage2DHeader(this._imageIdx);
        return this._header;
    }

    Destroy()
    {
        if (this._header)
            this._header.delete();
    }

    /**
     * Reads the raw image bytes asynchronously.
     *
     * @returns {Promise<Uint8Array>} Resolves with the image data buffer.
     */
    ReadImage()
    {
        return keepAlive(this._e57Reader.ReadImage(this._imageIdx));
    }

    /**
     * Reads the raw image bytes synchronously. Blocks until complete.
     *
     * @returns {Uint8Array} The image data buffer.
     */
    ReadImageSync()
    {
        return this._e57Reader.ReadImageSync(this._imageIdx);
    }

    /**
     * Releases the WASM memory backing an image buffer returned by `ReadImageSync` or `ReadImage`.
     * Call this once you are done with the buffer to release memory immediately
     * rather than waiting for the garbage collector.
     *
     * @param {Uint8Array} buffer - The buffer previously returned by `ReadImageSync` or `ReadImage`.
     */
    Release(buffer)
    {
        if (buffer && typeof buffer.free === 'function') buffer.free()
    }

    /**
     * Reads the image and converts it to a Base64-encoded string.
     *
     * @returns {Promise<string>} Resolves with the Base64 string.
     */
    ToBase64()
    {
        return this.ReadImage().then((imgData) => {
            const base64 = Buffer.from(imgData).toString("base64");
            this.Release(imgData);
            return base64;
        });
    }

    /**
     * Returns the file extension that matches this image's type.
     *
     * @returns {string} `".jpeg"`, `".png"`, or `".jpg"` as a fallback.
     */
    Extension()
    {
        const imageType = this.GetHeader().imageType;

        switch (imageType) {
            case E57.LibE57.Image2DType.ImageJPEG:
                return ".jpeg";
            case E57.LibE57.Image2DType.ImagePNG:
                return ".png";
            case E57.LibE57.Image2DType.ImageMaskPNG:
                return ".png";
            case E57.LibE57.Image2DType.E57_JPEG_IMAGE:
                return ".jpeg";
            case E57.LibE57.Image2DType.E57_PNG_IMAGE:
                return ".png";
            case E57.LibE57.Image2DType.E57_PNG_IMAGE_MASK:
                return ".png"
            default:
                return ".jpg";
        }
    }

    /**
     * Saves the image to disk. The file extension in `filePath` is replaced with
     * the correct extension for this image's type (see `Extension()`).
     *
     * @param {string} filePath - Destination path (extension will be overwritten).
     * @returns {void}
     */
    Save(filePath)
    {
        if (typeof window !== 'undefined')
            throw new Error('Save() is not available in the browser — use ReadImage() to get a Uint8Array instead')

        const outExtension = this.Extension();
        const newFilePath = path.join(path.dirname(filePath), path.basename(filePath, path.extname(filePath)) + outExtension);
        return this.ReadImage().then((imgData) => {
            return fs.promises.writeFile(newFilePath, imgData).then(() => {
                this.Release(imgData)
            })
        })
    }
}

/**
 * Opens an existing E57 file for reading.
 *
 * Provides access to all 3D scans (`E57ReaderScan`) and 2D images
 * (`E57ReaderImage`) stored in the file.
 *
 * @example
 * await E57.Init()
 * const reader = new E57Reader("scan.e57")
 * const scan = reader.GetScan(0)
 * const points = await scan.ReadScan()
 */
export class E57Reader {
    /**
     * Opens the E57 file at `filePath` and initialises scan and image
     * accessor objects for every entry in the file.
     *
     * @param {string} filePath - Absolute or relative path to the `.e57` file.
     */
    constructor(filePath, isMemFS = false)
    {
        const inputFilePath = isMemFS ? filePath : E57.ToFsPath(filePath);
        this._reader = new E57.LibE57.E57Reader(inputFilePath);

        var scansCount = this.GetData3DCount();
        this.scans = new Array(scansCount);
        for (var iScan = 0; iScan < scansCount; iScan++)
        {
            this.scans[iScan] = new E57ReaderScan(this._reader, iScan);
        }

        var imagesCount = this.GetImage2DCount();
        this.images = new Array(imagesCount);
        for (var iImage = 0; iImage < imagesCount; iImage++)
        {
            this.images[iImage] = new E57ReaderImage(this._reader, iImage);
        }
    }

    /**
     * Opens an E57 file from an in-memory buffer rather than a file path.
     *
     * The buffer is written to the Emscripten in-memory filesystem at
     * `/input.e57` and then opened via the normal `E57Reader` constructor.
     * Useful when the file has already been loaded into memory (e.g. via
     * `fs.readFileSync`, a network fetch, or a browser `File` object).
     *
     * @param {Uint8Array|Buffer} buffer - Raw bytes of the `.e57` file.
     * @returns {E57Reader} A fully initialised reader instance.
     *
     * @example
     * await E57.Init()
     * const buffer = fs.readFileSync('scan.e57')
     * const reader = E57Reader.FromBuffer(buffer)
     * console.log(reader.GetData3DCount())
     */
    static FromBuffer(buffer)
    {
        const memFsFilePath = "/" + crypto.randomUUID() + ".e57";
        E57.LibE57.FS.writeFile(memFsFilePath, buffer);
        const reader = new E57Reader(memFsFilePath, true);
        reader._memFsFilePath = memFsFilePath;
        return reader;
    }

    /**
     * Returns the file-level E57 header.
     *
     * @returns {object} `E57Root` struct from libE57Format.
     */
    GetHeader()
    {
        return this._reader.GetHeader();
    }

    /**
     * Returns the number of 3D scans in the file.
     *
     * @returns {number}
     */
    GetData3DCount()
    {
        return Number(this._reader.GetData3DCount());
    }

    /**
     * Returns the number of 2D images in the file.
     *
     * @returns {number}
     */
    GetImage2DCount()
    {
        return Number(this._reader.GetImage2DCount());
    }

    /**
     * Returns the scan accessor at `scanIdx`.
     *
     * @param {number} scanIdx - Zero-based scan index.
     * @returns {E57ReaderScan}
     */
    GetScan(scanIdx)
    {
        return this.scans[scanIdx];
    }

    /**
     * Returns the image accessor at `imageIdx`.
     *
     * @param {number} imageIdx - Zero-based image index.
     * @returns {E57ReaderImage}
     */
    GetImage(imageIdx)
    {
        return this.images[imageIdx];
    }

    /**
     * Closes the underlying E57 reader and releases its resources.
     */
    Close()
    {
        for (const scan  of this.scans)  scan.Destroy();
        for (const image of this.images) image.Destroy();
        
        if (this._reader)
        {
            this._reader.Close();
            this._reader.delete();
        }
        
        if (this._memFsFilePath)
            E57.LibE57.FS.unlink(this._memFsFilePath);
        
        this.scans  = null;
        this.images = null;
    }
}
