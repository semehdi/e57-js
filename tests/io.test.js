import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { E57, E57Reader, E57Writer, E57WriterScan } from '../dist/index.mjs'
import * as testsUtils from './utils.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUTPUT_DIR = path.join(__dirname, 'output')
// --- tests ------------------------------------------------------------------

describe('SimpleWriter', () => {
    before(async () => {
        await E57.Init()
        fs.mkdirSync(OUTPUT_DIR, { recursive: true })
    })

    after(() => {
        fs.rmSync(OUTPUT_DIR, { recursive: true, force: true })
    })

    it('PathError', () => {
        assert.throws(() => new E57Writer('./no-path/empty.e57'))
    })

    it('Empty', () => {
        const filePath = path.join(OUTPUT_DIR, 'empty.e57')
        new E57Writer(filePath).Close()

        const reader = testsUtils.openReader(filePath)
        assert.equal(Number(reader.GetData3DCount()),0)
        assert.equal(Number(reader.GetImage2DCount()),0)
        reader.Close()
    })

    it('ZeroPoints', () => {
        const filePath = path.join(OUTPUT_DIR, 'ZeroPoints.e57')
        const writer = new E57Writer(filePath)
        const scan = new E57WriterScan()
        scan.GetHeader().guid = 'Zero Points Header GUID'
        scan.GetHeader().pointFields.cartesianXField = true
        scan.GetHeader().pointFields.cartesianYField = true
        scan.GetHeader().pointFields.cartesianZField = true
        scan.GetHeader().cartesianBounds.xMinimum = 0.0
        writer.AddScanSync(scan)
        scan.Destroy()
        writer.Close()

        const reader = testsUtils.openReader(filePath)
        assert.equal(Number(reader.GetData3DCount()),1)
        const h = reader.GetScan(0).GetHeader()
        assert.equal(h.guid, 'Zero Points Header GUID')
        assert.equal(Number(h.pointCount), 0)
        reader.Close()
    })

    it('CartesianPoints', () => {
        const filePath = path.join(OUTPUT_DIR, 'CartesianPoints.e57')
        const numPoints = 1025
        const writer = new E57Writer(filePath)
        const scan = testsUtils.makeScan('Cartesian Points Header GUID', numPoints)
        writer.AddScanSync(scan)
        scan.Destroy()
        writer.Close()

        const reader = testsUtils.openReader(filePath)
        assert.equal(Number(reader.GetData3DCount()),1)
        const h = reader.GetScan(0).GetHeader()
        assert.equal(Number(h.pointCount), numPoints)

        const read = reader.GetScan(0).ReadScanSync()
        const first = read.get(0)
        assert.equal(Number(first.cartesianX), 0)
        assert.equal(Number(first.cartesianY), 0)
        assert.equal(Number(first.cartesianZ), 0)
        const last = read.get(numPoints - 1)
        assert.equal(Number(last.cartesianX), numPoints - 1)
        assert.equal(Number(last.cartesianY), numPoints - 1)
        assert.equal(Number(last.cartesianZ), numPoints - 1)
        reader.Close()
    })

    it('ColouredCartesianPoints', () => {
        const filePath = path.join(OUTPUT_DIR, 'ColouredCartesianPoints.e57')
        const numPoints = 1025
        const writer = new E57Writer(filePath)
        const scan = new E57WriterScan()
        scan.SetHeader(testsUtils.makeColouredCartesianHeader())
        scan.GetHeader().guid = 'Coloured Cartesian Points Header GUID'
        for (let i = 0; i < numPoints; i++) {
            const pt = new E57.LibE57.Point()
            pt.cartesianX = i; pt.cartesianY = i; pt.cartesianZ = i
            pt.colorRed = 0; pt.colorGreen = 0; pt.colorBlue = 255
            scan.AddPoint(pt)
        }

        writer.AddScanSync(scan)
        scan.Destroy()
        writer.Close()

        const reader = testsUtils.openReader(filePath)
        assert.equal(Number(reader.GetData3DCount()),1)
        const read = reader.GetScan(0).ReadScanSync()
        const pt = read.get(0)
        assert.equal(Number(pt.colorRed),   0)
        assert.equal(Number(pt.colorGreen), 0)
        assert.equal(Number(pt.colorBlue),  255)
        reader.Close()
    })

    it('ColouredCartesianPoints 16-bit', () => {
        const filePath = path.join(OUTPUT_DIR, 'ColouredCartesianPoints16bit.e57')
        const numPoints = 64
        const MAX16 = 65535

        const writer = new E57Writer(filePath)
        const scan = new E57WriterScan()
        scan.SetHeader(testsUtils.make16BitColouredCartesianHeader())
        scan.GetHeader().guid = 'Coloured Cartesian Points 16-bit Header GUID'
        for (let i = 0; i < numPoints; i++) {
            const pt = new E57.LibE57.Point()
            pt.cartesianX = i; pt.cartesianY = i; pt.cartesianZ = i
            pt.colorRed   = Math.trunc(i * 1024)
            pt.colorGreen = Math.trunc(MAX16 - i * 1024)
            pt.colorBlue  = Math.trunc(Math.trunc(MAX16 / 2))
            scan.AddPoint(pt)
        }

        writer.AddScanSync(scan)
        scan.Destroy()
        writer.Close()

        const reader = testsUtils.openReader(filePath)
        assert.equal(Number(reader.GetData3DCount()), 1)

        const h = reader.GetScan(0).GetHeader()
        assert.equal(Number(h.colorLimits.colorRedMaximum),   MAX16)
        assert.equal(Number(h.colorLimits.colorGreenMaximum), MAX16)
        assert.equal(Number(h.colorLimits.colorBlueMaximum),  MAX16)

        const read = reader.GetScan(0).ReadScanSync()
        const first = read.get(0)
        assert.equal(Number(first.colorRed),   0)
        assert.equal(Number(first.colorGreen), MAX16)
        assert.equal(Number(first.colorBlue),  Math.trunc(MAX16 / 2))

        const last = read.get(numPoints - 1)
        assert.equal(Number(last.colorRed),   Math.trunc((numPoints - 1) * 1024))
        assert.equal(Number(last.colorGreen), Math.trunc(MAX16 - (numPoints - 1) * 1024))
        assert.equal(Number(last.colorBlue),  Math.trunc(MAX16 / 2))
        reader.Close()
    })

    it('ColouredCubeScaledInt', () => {
        const filePath = path.join(OUTPUT_DIR, 'ColouredCubeScaledInt.e57')
        const random = testsUtils.createRandom(42)
        const writer = new E57Writer(filePath)
        const scan = new E57WriterScan()
        scan.SetHeader(testsUtils.makeColouredCartesianHeader())
        scan.GetHeader().guid        = 'Cube Scaled Int Scan Header GUID'
        scan.GetHeader().description = 'e57-js test: cube of coloured points using scaled integers'
        scan.GetHeader().pointFields.pointRangeNodeType = E57.LibE57.NumericalNodeType.ScaledInteger
        scan.GetHeader().pointFields.pointRangeScale    = 0.001
        testsUtils.generateCubePoints(1.0, 1280, random, (face, [x, y, z]) => {
            const pt = new E57.LibE57.Point()
            pt.cartesianX = x; pt.cartesianY = y; pt.cartesianZ = z
            ;[pt.colorRed, pt.colorGreen, pt.colorBlue] = testsUtils.FACE_COLORS[face]
            scan.AddPoint(pt)
        })

        writer.AddScanSync(scan)
        scan.Destroy()
        writer.Close()

        const reader = testsUtils.openReader(filePath)
        assert.equal(Number(reader.GetData3DCount()),1)
        const h = reader.GetScan(0).GetHeader()
        assert.equal(Number(h.pointCount), 1280 * 6)
        assert.equal(Number(h.pointFields.pointRangeNodeType), Number(E57.LibE57.NumericalNodeType.ScaledInteger))
        assert.equal(Number(h.pointFields.pointRangeScale), 0.001)
        reader.Close()
    })

    it('GeorefScaledInt', () => {
        // Scanner positioned at the city of Paris in EPSG:3857 (Web Mercator, meters)
        const ORIGIN_X = 261848.4   // easting
        const ORIGIN_Y = 6250566.5  // northing
        const ORIGIN_Z = 35.0       // elevation above ground (m)

        const filePath = path.join(OUTPUT_DIR, 'GeorefScaledInt.e57')
        const numPoints = 128
        const writer = new E57Writer(filePath)
        const scan = new E57WriterScan()
        scan.GetHeader().guid = 'Georef Scaled Int Header GUID'
        scan.GetHeader().pointFields.cartesianXField    = true
        scan.GetHeader().pointFields.cartesianYField    = true
        scan.GetHeader().pointFields.cartesianZField    = true
        scan.GetHeader().pointFields.pointRangeNodeType = E57.LibE57.NumericalNodeType.ScaledInteger
        scan.GetHeader().pointFields.pointRangeScale    = 0.001

        // identity rotation — EPSG:3857 axes align with the scanner axes
        scan.GetHeader().pose.rotation.w = 1.0
        scan.GetHeader().pose.rotation.x = 0.0
        scan.GetHeader().pose.rotation.y = 0.0
        scan.GetHeader().pose.rotation.z = 0.0
        scan.GetHeader().pose.translation.x = ORIGIN_X
        scan.GetHeader().pose.translation.y = ORIGIN_Y
        scan.GetHeader().pose.translation.z = ORIGIN_Z

        // local points relative to the scanner position
        for (let i = 0; i < numPoints; i++) {
            const pt = new E57.LibE57.Point()
            pt.cartesianX = i * 0.25
            pt.cartesianY = i * 0.10
            pt.cartesianZ = i * 0.05
            scan.AddPoint(pt)
        }

        writer.AddScanSync(scan)
        scan.Destroy()
        writer.Close()

        const reader = testsUtils.openReader(filePath)
        assert.equal(Number(reader.GetData3DCount()), 1)

        const h = reader.GetScan(0).GetHeader()
        assert.equal(Number(h.pointCount), numPoints)
        assert.equal(Number(h.pointFields.pointRangeNodeType), Number(E57.LibE57.NumericalNodeType.ScaledInteger))
        assert.equal(Number(h.pointFields.pointRangeScale), 0.001)

        assert.equal(Number(h.pose.rotation.w), 1.0)
        assert.equal(Number(h.pose.rotation.x), 0.0)
        assert.equal(Number(h.pose.rotation.y), 0.0)
        assert.equal(Number(h.pose.rotation.z), 0.0)
        assert.equal(Number(h.pose.translation.x), ORIGIN_X)
        assert.equal(Number(h.pose.translation.y), ORIGIN_Y)
        assert.equal(Number(h.pose.translation.z), ORIGIN_Z)

        // apply pose to every point and verify global EPSG:3857 coordinates
        const pts = reader.GetScan(0).ReadScanSync()
        for (let i = 0; i < numPoints; i++) {
            const pt = pts.get(i)
            assert.ok(Math.abs(Number(pt.cartesianX) - (ORIGIN_X + i * 0.25)) < 1e-5)
            assert.ok(Math.abs(Number(pt.cartesianY) - (ORIGIN_Y + i * 0.10)) < 1e-5)
            assert.ok(Math.abs(Number(pt.cartesianZ) - (ORIGIN_Z + i * 0.05)) < 1e-5)
        }

        // Do not apply pose to every point and verify global EPSG:3857 coordinates
        const ptsNoTransform = reader.GetScan(0).ReadScanSync(false)
        for (let i = 0; i < numPoints; i++) {
            const pt = ptsNoTransform.get(i)
            assert.ok(Math.abs(Number(pt.cartesianX) - i * 0.25) < 1e-5)
            assert.ok(Math.abs(Number(pt.cartesianY) - i * 0.10) < 1e-5)
            assert.ok(Math.abs(Number(pt.cartesianZ) - i * 0.05) < 1e-5)
        }
        reader.Close()
    })

    it('GeorefSpherical', () => {
        // Scanner positioned at Paris in EPSG:3857 (Web Mercator, meters)
        const ORIGIN_X = 261848.4
        const ORIGIN_Y = 6250566.5
        const ORIGIN_Z = 35.0

        const filePath = path.join(OUTPUT_DIR, 'GeorefSpherical.e57')
        const numPoints = 128
        const writer = new E57Writer(filePath)
        const scan = new E57WriterScan()
        scan.GetHeader().guid = 'Georef Scaled Int Spherical Header GUID'
        scan.GetHeader().pointFields.sphericalRangeField     = true
        scan.GetHeader().pointFields.sphericalAzimuthField   = true
        scan.GetHeader().pointFields.sphericalElevationField = true

        // identity rotation — EPSG:3857 axes align with the scanner axes
        scan.GetHeader().pose.rotation.w = 1.0
        scan.GetHeader().pose.rotation.x = 0.0
        scan.GetHeader().pose.rotation.y = 0.0
        scan.GetHeader().pose.rotation.z = 0.0
        scan.GetHeader().pose.translation.x = ORIGIN_X
        scan.GetHeader().pose.translation.y = ORIGIN_Y
        scan.GetHeader().pose.translation.z = ORIGIN_Z

        // local Cartesian offsets converted to spherical for storage
        for (let i = 0; i < numPoints; i++) {
            const pt = new E57.LibE57.Point()
            pt.cartesianX = (i + 1) * 0.25
            pt.cartesianY = (i + 1) * 0.10
            pt.cartesianZ = (i + 1) * 0.05
            pt.cartesianToSpherical()
            scan.AddPoint(pt)
        }

        writer.AddScanSync(scan)
        writer.Close()

        const reader = testsUtils.openReader(filePath)
        assert.equal(Number(reader.GetData3DCount()), 1)

        const h = reader.GetScan(0).GetHeader()
        assert.equal(Number(h.pointCount), numPoints)
        assert.ok(h.pointFields.sphericalRangeField)
        assert.ok(h.pointFields.sphericalAzimuthField)
        assert.ok(h.pointFields.sphericalElevationField)

        assert.equal(Number(h.pose.rotation.w), 1.0)
        assert.equal(Number(h.pose.rotation.x), 0.0)
        assert.equal(Number(h.pose.rotation.y), 0.0)
        assert.equal(Number(h.pose.rotation.z), 0.0)
        assert.equal(Number(h.pose.translation.x), ORIGIN_X)
        assert.equal(Number(h.pose.translation.y), ORIGIN_Y)
        assert.equal(Number(h.pose.translation.z), ORIGIN_Z)

        // with transform: sphericalToCartesian + pose applied → global EPSG:3857 Cartesian
        const pts = reader.GetScan(0).ReadScanSync()
        for (let i = 0; i < numPoints; i++) {
            const pt = pts.get(i)
            // 1 mm tolerance: ScaledInteger (scale=0.001) propagates through spherical→Cartesian
            assert.ok(Math.abs(Number(pt.cartesianX) - (ORIGIN_X + (i + 1) * 0.25)) < 1e-5)
            assert.ok(Math.abs(Number(pt.cartesianY) - (ORIGIN_Y + (i + 1) * 0.10)) < 1e-5)
            assert.ok(Math.abs(Number(pt.cartesianZ) - (ORIGIN_Z + (i + 1) * 0.05)) < 1e-5)
        }

        // without transform: raw spherical values as stored
        const ptsNoTransform = reader.GetScan(0).ReadScanSync(false)
        for (let i = 0; i < numPoints; i++) {
            const pt = ptsNoTransform.get(i)
            assert.ok(Math.abs(Number(pt.sphericalRange)     - scan.GetPoints()[i].sphericalRange)     < 1e-5)
            assert.ok(Math.abs(Number(pt.sphericalAzimuth)   - scan.GetPoints()[i].sphericalAzimuth)   < 1e-5)
            assert.ok(Math.abs(Number(pt.sphericalElevation) - scan.GetPoints()[i].sphericalElevation) < 1e-5)
        }
        scan.Destroy()
        reader.Close()
    })

    it('CartesianPoseRotation', () => {
        // 90° rotation around Z: w = 1/√2, z = 1/√2
        // Rotation matrix: [ 0 -1  0 ]
        //                  [ 1  0  0 ]
        //                  [ 0  0  1 ]
        // → local (x, 0, 0) maps to global (TX, x + TY, TZ)
        const SQRT2_2 = Math.SQRT2 / 2
        const TX = 10.0, TY = 20.0, TZ = 5.0

        const filePath = path.join(OUTPUT_DIR, 'CartesianPoseRotation.e57')
        const numPoints = 64
        const writer = new E57Writer(filePath)
        const scan = new E57WriterScan()
        scan.GetHeader().guid = 'Cartesian Pose Rotation Header GUID'
        scan.GetHeader().pointFields.cartesianXField = true
        scan.GetHeader().pointFields.cartesianYField = true
        scan.GetHeader().pointFields.cartesianZField = true

        scan.GetHeader().pose.rotation.w = SQRT2_2
        scan.GetHeader().pose.rotation.x = 0.0
        scan.GetHeader().pose.rotation.y = 0.0
        scan.GetHeader().pose.rotation.z = SQRT2_2
        scan.GetHeader().pose.translation.x = TX
        scan.GetHeader().pose.translation.y = TY
        scan.GetHeader().pose.translation.z = TZ

        // local points along the X axis
        for (let i = 0; i < numPoints; i++) {
            const pt = new E57.LibE57.Point()
            pt.cartesianX = i * 0.5
            pt.cartesianY = 0
            pt.cartesianZ = 0
            scan.AddPoint(pt)
        }

        writer.AddScanSync(scan)
        scan.Destroy()
        writer.Close()

        const reader = testsUtils.openReader(filePath)
        assert.equal(Number(reader.GetData3DCount()), 1)

        const h = reader.GetScan(0).GetHeader()
        assert.equal(Number(h.pointCount), numPoints)
        assert.ok(Math.abs(Number(h.pose.rotation.w) - SQRT2_2) < 1e-10)
        assert.ok(Math.abs(Number(h.pose.rotation.z) - SQRT2_2) < 1e-10)
        assert.equal(Number(h.pose.translation.x), TX)
        assert.equal(Number(h.pose.translation.y), TY)
        assert.equal(Number(h.pose.translation.z), TZ)

        // with transform: local X rotates into global Y
        const pts = reader.GetScan(0).ReadScanSync()
        for (let i = 0; i < numPoints; i++) {
            const pt = pts.get(i)
            assert.ok(Math.abs(Number(pt.cartesianX) - TX)              < 1e-5)
            assert.ok(Math.abs(Number(pt.cartesianY) - (i * 0.5 + TY)) < 1e-5)
            assert.ok(Math.abs(Number(pt.cartesianZ) - TZ)              < 1e-5)
        }

        // without transform: raw local Cartesian values
        const ptsNoTransform = reader.GetScan(0).ReadScanSync(false)
        for (let i = 0; i < numPoints; i++) {
            const pt = ptsNoTransform.get(i)
            assert.ok(Math.abs(Number(pt.cartesianX) - i * 0.5) < 1e-5)
            assert.ok(Math.abs(Number(pt.cartesianY))            < 1e-5)
            assert.ok(Math.abs(Number(pt.cartesianZ))            < 1e-5)
        }
        reader.Close()
    })

    it('ScanPoints chunk-by-chunk', () => {
        const filePath = path.join(OUTPUT_DIR, 'ChunkRead.e57')
        const numPoints = 1024
        const chunkSize = 50
        const writer = new E57Writer(filePath)
        const writerScan = testsUtils.makeScan('Chunk Read Header GUID', numPoints)
        writer.AddScanSync(writerScan)
        writerScan.Destroy()
        writer.Close()

        const reader = testsUtils.openReader(filePath)
        const scan = reader.GetScan(0)
        assert.equal(Number(scan.GetHeader().pointCount), numPoints)

        let totalRead = 0
        let expectedIndex = 0

        scan.ScanPoints(chunkSize, (chunk) => {
            const size = Number(chunk.count)
            assert.ok(size > 0)
            assert.ok(size <= chunkSize)

            for (let i = 0; i < size; i++) {
                const pt = chunk.get(i)
                assert.equal(Number(pt.cartesianX), expectedIndex)
                assert.equal(Number(pt.cartesianY), expectedIndex)
                assert.equal(Number(pt.cartesianZ), expectedIndex)
                expectedIndex++
            }

            totalRead += size
        })

        assert.equal(totalRead, numPoints)
        reader.Close()
    })

    it('MultipleScans read points from all scans', () => {
        const filePath  = path.join(OUTPUT_DIR, 'MultipleScansReadPoints.e57')
        const numPoints = 500
        const writer    = new E57Writer(filePath)

        // scan 0: x = i, y = 0, z = 0
        const scan0 = new E57WriterScan()
        scan0.GetHeader().guid = 'multi-scan-read-0'
        scan0.GetHeader().pointFields.cartesianXField = true
        scan0.GetHeader().pointFields.cartesianYField = true
        scan0.GetHeader().pointFields.cartesianZField = true
        for (let i = 0; i < numPoints; i++) {
            const pt = new E57.LibE57.Point()
            pt.cartesianX = i; pt.cartesianY = 0; pt.cartesianZ = 0
            scan0.AddPoint(pt)
        }
        writer.AddScanSync(scan0)
        scan0.Destroy()

        // scan 1: x = 0, y = i, z = 0
        const scan1 = new E57WriterScan()
        scan1.GetHeader().guid = 'multi-scan-read-1'
        scan1.GetHeader().pointFields.cartesianXField = true
        scan1.GetHeader().pointFields.cartesianYField = true
        scan1.GetHeader().pointFields.cartesianZField = true
        for (let i = 0; i < numPoints; i++) {
            const pt = new E57.LibE57.Point()
            pt.cartesianX = 0; pt.cartesianY = i; pt.cartesianZ = 0
            scan1.AddPoint(pt)
        }
        writer.AddScanSync(scan1)
        scan1.Destroy()

        writer.Close()

        const reader = testsUtils.openReader(filePath)
        assert.equal(Number(reader.GetData3DCount()), 2)

        let total0 = 0
        reader.GetScan(0).ScanPoints(100, (chunk) => {
            for (let i = 0; i < chunk.count; i++) {
                const pt = chunk.get(i)
                assert.equal(Number(pt.cartesianX), total0 + i)
                assert.equal(Number(pt.cartesianY), 0)
                assert.equal(Number(pt.cartesianZ), 0)
            }
            total0 += chunk.count
        })
        assert.equal(total0, numPoints)

        let total1 = 0
        reader.GetScan(1).ScanPoints(100, (chunk) => {
            for (let i = 0; i < chunk.count; i++) {
                const pt = chunk.get(i)
                assert.equal(Number(pt.cartesianX), 0)
                assert.equal(Number(pt.cartesianY), total1 + i)
                assert.equal(Number(pt.cartesianZ), 0)
            }
            total1 += chunk.count
        })
        assert.equal(total1, numPoints)
        reader.Close()
    })

    it('MultipleScans re-read a scan after reading another one', () => {
        const filePath  = path.join(OUTPUT_DIR, 'MultipleScansReRead.e57')
        const numPoints = 500
        const writer    = new E57Writer(filePath)
        for (const guid of ['re-read-0', 're-read-1']) {
            const writerScan = testsUtils.makeScan(guid, numPoints)
            writer.AddScanSync(writerScan)
            writerScan.Destroy()
        }
        writer.Close()

        const reader = testsUtils.openReader(filePath)
        for (const scanIdx of [0, 1, 0]) {
            let total = 0
            reader.GetScan(scanIdx).ScanPoints(100, (chunk) => {
                for (let i = 0; i < chunk.count; i++)
                    assert.equal(Number(chunk.get(i).cartesianX), total + i)
                total += chunk.count
            })
            assert.equal(total, numPoints)
        }
        reader.Close()
    })

    it('MultipleScans partial read, switch scan, then read the first scan again', () => {
        const filePath   = path.join(OUTPUT_DIR, 'MultipleScansPartialSwitch.e57')
        const scanCounts = [500, 300, 700, 250]
        const chunkSize  = 100
        const writer     = new E57Writer(filePath)

        scanCounts.forEach((count, s) => {
            const writerScan = new E57WriterScan()
            writerScan.GetHeader().guid = `partial-${s}`
            writerScan.GetHeader().pointFields.cartesianXField = true
            writerScan.GetHeader().pointFields.cartesianYField = true
            writerScan.GetHeader().pointFields.cartesianZField = true
            for (let i = 0; i < count; i++) {
                const pt = new E57.LibE57.Point()
                pt.cartesianX = i; pt.cartesianY = s; pt.cartesianZ = 0
                writerScan.AddPoint(pt)
            }
            writer.AddScanSync(writerScan)
            writerScan.Destroy()
        })
        writer.Close()

        const reader = testsUtils.openReader(filePath)
        assert.equal(Number(reader.GetData3DCount()), scanCounts.length)

        const checkChunk = (chunk, s, start) => {
            for (let i = 0; i < chunk.count; i++) {
                assert.equal(Number(chunk.cartesianX[i]), start + i)
                assert.equal(Number(chunk.cartesianY[i]), s)
            }
        }
        const readChunk = (s, start) => {
            const chunk = reader.GetScan(s).ReadPointsSync(chunkSize)
            assert.equal(chunk.count, Math.min(chunkSize, scanCounts[s] - start))
            checkChunk(chunk, s, start)
            chunk.delete()
        }
        const readAll = (s) => {
            for (let pos = 0; pos < scanCounts[s]; pos += chunkSize)
                readChunk(s, pos)
        }

        readChunk(0, 0)
        readChunk(1, 0)
        readChunk(2, 0)
        readChunk(2, 100)
        readChunk(3, 0)

        readAll(0)

        readChunk(2, 0)
        readChunk(1, 0)
        readAll(2)

        let start1 = 0
        reader.GetScan(1).ScanPoints(chunkSize, (chunk) => {
            checkChunk(chunk, 1, start1)
            start1 += chunk.count
        })
        assert.equal(start1, scanCounts[1])

        const points3 = reader.GetScan(3).ReadScanSync()
        assert.equal(points3.count, scanCounts[3])
        checkChunk(points3, 3, 0)
        points3.delete()

        reader.Close()
    })

    it('SphericalCubePoints', () => {
        const filePath = path.join(OUTPUT_DIR, 'SphericalCubePoints.e57')
        const random = testsUtils.createRandom(42)
        const writer = new E57Writer(filePath)
        const scan = new E57WriterScan()
        scan.GetHeader().guid = 'Spherical Cube Points Header GUID'
        scan.GetHeader().pointFields.sphericalRangeField     = true
        scan.GetHeader().pointFields.sphericalAzimuthField   = true
        scan.GetHeader().pointFields.sphericalElevationField = true
        testsUtils.generateSphericalCubePoints(1.0, 1280, random, (_, { range, azimuth, elevation }) => {
            const pt = new E57.LibE57.Point()
            pt.sphericalRange     = range
            pt.sphericalAzimuth   = azimuth
            pt.sphericalElevation = elevation
            scan.AddPoint(pt)
        })

        writer.AddScanSync(scan)
        writer.Close()

        const reader = testsUtils.openReader(filePath)
        assert.equal(Number(reader.GetData3DCount()), 1)
        const h = reader.GetScan(0).GetHeader()
        assert.equal(Number(h.pointCount), 1280 * 6)
        assert.ok(h.pointFields.sphericalRangeField)
        assert.ok(h.pointFields.sphericalAzimuthField)
        assert.ok(h.pointFields.sphericalElevationField)

        const read = reader.GetScan(0).ReadScanSync()
        const first = read.get(0)
        assert.ok(Number(first.sphericalRange) > 0)
        assert.ok(Math.abs(Number(first.sphericalRange)     - scan.GetPoints()[0].sphericalRange)     < 1e-5)
        assert.ok(Math.abs(Number(first.sphericalAzimuth)   - scan.GetPoints()[0].sphericalAzimuth)   < 1e-5)
        assert.ok(Math.abs(Number(first.sphericalElevation) - scan.GetPoints()[0].sphericalElevation) < 1e-5)
        scan.Destroy()
        reader.Close()
    })

    it('ChineseFileName', () => {
        const filePath = path.join(OUTPUT_DIR, '测试点云.e57')
        new E57Writer(filePath).Close()

        const reader = testsUtils.openReader(filePath)
        assert.equal(Number(reader.GetData3DCount()),0)
        reader.Close()
    })

    it('UmlautFileName', () => {
        const filePath = path.join(OUTPUT_DIR, 'test filename äöü.e57')
        new E57Writer(filePath).Close()

        const reader = testsUtils.openReader(filePath)
        assert.equal(Number(reader.GetData3DCount()),0)
        reader.Close()
    })

    it('ToBuffer', () => {
        const numPoints = 64
        const writer = E57Writer.ToBuffer()
        const scan = testsUtils.makeScan('ToBuffer Header GUID', numPoints)
        writer.AddScanSync(scan)
        scan.Destroy()
        const bytes = writer.Close()

        assert.ok(bytes instanceof Uint8Array)
        assert.ok(bytes.byteLength > 0)

        const reader = E57Reader.FromBuffer(bytes)
        assert.equal(Number(reader.GetData3DCount()), 1)
        assert.equal(reader.GetScan(0).GetHeader().guid, 'ToBuffer Header GUID')
        assert.equal(Number(reader.GetScan(0).GetHeader().pointCount), numPoints)

        const pts = reader.GetScan(0).ReadScanSync()
        for (let i = 0; i < numPoints; i++) {
            const pt = pts.get(i)
            assert.equal(Number(pt.cartesianX), i)
            assert.equal(Number(pt.cartesianY), i)
            assert.equal(Number(pt.cartesianZ), i)
        }
        reader.Close()
    })

    it('FromBuffer', () => {
        const filePath = path.join(OUTPUT_DIR, 'FromBuffer.e57')
        const numPoints = 64
        const writer = new E57Writer(filePath)
        const scan = testsUtils.makeScan('FromBuffer Header GUID', numPoints)
        writer.AddScanSync(scan)
        scan.Destroy()
        writer.Close()

        const buffer = fs.readFileSync(filePath)
        const reader = E57Reader.FromBuffer(buffer)

        assert.equal(Number(reader.GetData3DCount()), 1)
        assert.equal(reader.GetScan(0).GetHeader().guid, 'FromBuffer Header GUID')
        assert.equal(Number(reader.GetScan(0).GetHeader().pointCount), numPoints)

        const pts = reader.GetScan(0).ReadScanSync()
        for (let i = 0; i < numPoints; i++) {
            const pt = pts.get(i)
            assert.equal(Number(pt.cartesianX), i)
            assert.equal(Number(pt.cartesianY), i)
            assert.equal(Number(pt.cartesianZ), i)
        }
        reader.Close()
    })
})
