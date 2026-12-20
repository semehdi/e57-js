#pragma once

#include <cstdint>
#include <cstdlib>
#include <new>

#include "E57SimpleData.h"

using namespace e57;

class Point
{
public:
    double cartesianX, cartesianY, cartesianZ, intensity, timeStamp;
    double sphericalRange, sphericalAzimuth, sphericalElevation;
    int8_t cartesianInvalidState, isIntensityInvalid, isColorInvalid, returnIndex, returnCount;
    int8_t isTimeStampInvalid;
    uint16_t colorRed, colorGreen, colorBlue;
    int32_t rowIndex, columnIndex;
    float normalX, normalY, normalZ;

    Point(Data3DPointsDouble* pointData, int64_t idx);
    Point();

    void transform(const RigidBodyTransform& t);

    void cartesianToSpherical();
    void sphericalToCartesian();
};

// (C++ type, JS typed array, Point member, Data3D availability flag)
#define POINT_FIELDS(X) \
    X(double,   Float64Array, cartesianX,            cartesianXField)            \
    X(double,   Float64Array, cartesianY,            cartesianYField)            \
    X(double,   Float64Array, cartesianZ,            cartesianZField)            \
    X(int8_t,   Int8Array,    cartesianInvalidState, cartesianInvalidStateField) \
    X(double,   Float64Array, sphericalRange,        sphericalRangeField)        \
    X(double,   Float64Array, sphericalAzimuth,      sphericalAzimuthField)      \
    X(double,   Float64Array, sphericalElevation,    sphericalElevationField)    \
    X(int32_t,  Int32Array,   rowIndex,              rowIndexField)              \
    X(int32_t,  Int32Array,   columnIndex,           columnIndexField)           \
    X(int8_t,   Int8Array,    returnIndex,           returnIndexField)           \
    X(int8_t,   Int8Array,    returnCount,           returnCountField)           \
    X(double,   Float64Array, timeStamp,             timeStampField)             \
    X(int8_t,   Int8Array,    isTimeStampInvalid,    isTimeStampInvalidField)    \
    X(double,   Float64Array, intensity,             intensityField)             \
    X(int8_t,   Int8Array,    isIntensityInvalid,    isIntensityInvalidField)    \
    X(uint16_t, Uint16Array,  colorRed,              colorRedField)              \
    X(uint16_t, Uint16Array,  colorGreen,            colorGreenField)            \
    X(uint16_t, Uint16Array,  colorBlue,             colorBlueField)             \
    X(int8_t,   Int8Array,    isColorInvalid,        isColorInvalidField)        \
    X(float,    Float32Array, normalX,               normalXField)               \
    X(float,    Float32Array, normalY,               normalYField)               \
    X(float,    Float32Array, normalZ,               normalZField)

/**
 * Struct-of-arrays point container: one malloc'd buffer per field present in
 * the scan (nullptr otherwise).
 */
struct PointArrays
{
    int64_t count = 0;
#define X(T, JS, name, flag) T* name = nullptr;
    POINT_FIELDS(X)
#undef X

    PointArrays() = default;
    PointArrays(const PointArrays&) = delete;
    PointArrays& operator=(const PointArrays&) = delete;

    ~PointArrays()
    {
#define X(T, JS, name, flag) std::free(name);
        POINT_FIELDS(X)
#undef X
    }

    void reserve(const PointStandardizedFieldsAvailable& fields, int64_t n)
    {
        const size_t size = static_cast<size_t>(n > 0 ? n : 1);
#define X(T, JS, name, flag) \
        if (fields.flag) { name = static_cast<T*>(std::malloc(size * sizeof(T))); if (!name) throw std::bad_alloc(); }
        POINT_FIELDS(X)
#undef X
    }

    void emplace_back(const Point& p)
    {
#define X(T, JS, name, flag) if (name) name[count] = p.name;
        POINT_FIELDS(X)
#undef X
        count++;
    }
};
