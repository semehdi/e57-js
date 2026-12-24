import e57 from "../../build/libe57-js.js"
import path from "path"

/**
 * Static class that initialises the underlying Emscripten/WebAssembly module and
 * exposes the compiled libE57Format API.
 *
 * `E57.Init()` **must** be awaited before creating any `E57Reader` or `E57Writer`.
 *
 * @example
 * import { E57 } from './e57_init.js'
 * await E57.Init()
 * console.log(E57.LibE57) // the raw Emscripten module
 */
export class E57 {
    /**
     * The initialised Emscripten module. `null` until `Init()` resolves.
     *
     * Exposes the full libE57Format binding surface, including:
     * - Constructors: `E57Reader`, `E57Writer`, `Data3D`, `Point`, `ImageHeader`
     * - Enums: `Image2DType`, `Image2DProjection`, `NumericalNodeType`, `NodeType`, …
     * - Helper types: `Translation`, `Quaternion`, `RigidBodyTransform`, `CartesianBounds`, …
     *
     * @type {object|null}
     */
    static LibE57 = null;

    /** Host directory -> mount point in the Emscripten filesystem. */
    static _mounts = new Map();

    /**
     * Returns the Emscripten filesystem path for a file of the host filesystem.
     * The directory of the file is mounted (once) with NODEFS, so any path
     * works on every platform, including any Windows drive.
     *
     * @param {string} filePath - Absolute or relative path on the host.
     * @returns {string}
     */
    static ToFsPath(filePath)
    {
        const resolved = path.resolve(filePath);
        const dir = path.dirname(resolved);

        let mountPoint = E57._mounts.get(dir);
        if (!mountPoint)
        {
            const FS = E57.LibE57.FS;
            mountPoint = "/" + crypto.randomUUID();
            FS.mkdir(mountPoint);
            try {
                FS.mount(FS.filesystems.NODEFS, { root: dir }, mountPoint);
            } catch (e) {
                FS.rmdir(mountPoint);
                throw e;
            }
            E57._mounts.set(dir, mountPoint);
        }
        return mountPoint + "/" + path.basename(resolved);
    }

    /**
     * Loads the WebAssembly module and populates `E57.LibE57`. Safe to call multiple times — resolves immediately
     * if the module is already initialised.
     *
     * @returns {Promise<void>} Resolves when the module is ready to use.
     *
     * @example
     * await E57.Init()
     */
    static Init()
    {
        if (E57.LibE57 !== null)
            return Promise.resolve();

        return e57().then(function(e57Module) {
            E57.LibE57 = e57Module;
        });
    }
}
