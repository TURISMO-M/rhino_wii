#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <malloc.h>
#include <math.h>
#include <stdint.h>
#include <gccore.h>
#include <wiiuse/wpad.h>

#define FIFO_SIZE (256 * 1024)

#define WORLD_X 24
#define WORLD_Y 16
#define WORLD_Z 24

#ifndef M_PI
#define M_PI 3.14159265358979323846f
#endif

enum BlockType {
    BLOCK_AIR = 0,
    BLOCK_GRASS = 1,
    BLOCK_DIRT = 2,
    BLOCK_STONE = 3,
    BLOCK_WOOD = 4,
    BLOCK_LEAVES = 5,
    BLOCK_BRICK = 6,
    BLOCK_GOLD = 7,
    BLOCK_COUNT = 8
};

struct RGB {
    u8 r, g, b;
};

static const RGB BLOCK_COLORS[BLOCK_COUNT] = {
    {   0,   0,   0 }, // AIR
    {  86, 168,  62 }, // GRASS
    { 134,  96,  67 }, // DIRT
    { 132, 136, 140 }, // STONE
    { 118,  84,  48 }, // WOOD
    {  52, 128,  46 }, // LEAVES
    { 176,  82,  64 }, // BRICK
    { 235, 198,  52 }  // GOLD
};

static const char *BLOCK_NAMES[BLOCK_COUNT] = {
    "AIR",
    "GRASS",
    "DIRT",
    "STONE",
    "WOOD",
    "LEAVES",
    "BRICK",
    "GOLD"
};

static void *frameBuffer[2] = { NULL, NULL };
static GXRModeObj *rmode = NULL;
static void *gp_fifo = NULL;

static u8 world[WORLD_X][WORLD_Y][WORLD_Z];

// Player state
static float playerX = 12.5f;
static float playerY = 8.0f;
static float playerZ = 12.5f;
static float velY = 0.0f;
static float yawDeg = 0.0f;
static float pitchDeg = -10.0f;
static bool isGrounded = false;

static u8 selectedBlock = BLOCK_GRASS;
static bool isPaused = false;
static int pauseSelection = 0;

// Raycast target
static bool hasTarget = false;
static int targetX = 0, targetY = 0, targetZ = 0;
static int placeX = 0, placeY = 0, placeZ = 0;

// Minimal 5x7 uppercase + digit bitmap font (rows stored top-to-bottom, 5 bits per row)
static const u8 FONT_5X7[][7] = {
    {0x0E,0x11,0x11,0x1F,0x11,0x11,0x11}, // A
    {0x1E,0x11,0x11,0x1E,0x11,0x11,0x1E}, // B
    {0x0E,0x11,0x10,0x10,0x10,0x11,0x0E}, // C
    {0x1E,0x11,0x11,0x11,0x11,0x11,0x1E}, // D
    {0x1F,0x10,0x10,0x1E,0x10,0x10,0x1F}, // E
    {0x1F,0x10,0x10,0x1E,0x10,0x10,0x10}, // F
    {0x0E,0x11,0x10,0x17,0x11,0x11,0x0F}, // G
    {0x11,0x11,0x11,0x1F,0x11,0x11,0x11}, // H
    {0x0E,0x04,0x04,0x04,0x04,0x04,0x0E}, // I
    {0x07,0x02,0x02,0x02,0x12,0x12,0x0C}, // J
    {0x11,0x12,0x14,0x18,0x14,0x12,0x11}, // K
    {0x10,0x10,0x10,0x10,0x10,0x10,0x1F}, // L
    {0x11,0x1B,0x15,0x15,0x11,0x11,0x11}, // M
    {0x11,0x19,0x15,0x13,0x11,0x11,0x11}, // N
    {0x0E,0x11,0x11,0x11,0x11,0x11,0x0E}, // O
    {0x1E,0x11,0x11,0x1E,0x10,0x10,0x10}, // P
    {0x0E,0x11,0x11,0x11,0x15,0x12,0x0D}, // Q
    {0x1E,0x11,0x11,0x1E,0x14,0x12,0x11}, // R
    {0x0F,0x10,0x10,0x0E,0x01,0x01,0x1E}, // S
    {0x1F,0x04,0x04,0x04,0x04,0x04,0x04}, // T
    {0x11,0x11,0x11,0x11,0x11,0x11,0x0E}, // U
    {0x11,0x11,0x11,0x11,0x11,0x0A,0x04}, // V
    {0x11,0x11,0x11,0x15,0x15,0x1B,0x11}, // W
    {0x11,0x11,0x0A,0x04,0x0A,0x11,0x11}, // X
    {0x11,0x11,0x0A,0x04,0x04,0x04,0x04}, // Y
    {0x1F,0x01,0x02,0x04,0x08,0x10,0x1F}, // Z
    {0x0E,0x11,0x13,0x15,0x19,0x11,0x0E}, // 0
    {0x04,0x0C,0x04,0x04,0x04,0x04,0x0E}, // 1
    {0x0E,0x11,0x01,0x06,0x08,0x10,0x1F}, // 2
    {0x1E,0x01,0x01,0x0E,0x01,0x01,0x1E}, // 3
    {0x02,0x06,0x0A,0x12,0x1F,0x02,0x02}, // 4
    {0x1F,0x10,0x1E,0x01,0x01,0x11,0x0E}, // 5
    {0x0E,0x10,0x10,0x1E,0x11,0x11,0x0E}, // 6
    {0x1F,0x01,0x02,0x04,0x08,0x08,0x08}, // 7
    {0x0E,0x11,0x11,0x0E,0x11,0x11,0x0E}, // 8
    {0x0E,0x11,0x11,0x0F,0x01,0x01,0x0E}, // 9
    {0x00,0x04,0x04,0x1F,0x04,0x04,0x00}, // + (index 36)
    {0x00,0x00,0x00,0x1F,0x00,0x00,0x00}, // - (index 37)
    {0x10,0x08,0x04,0x02,0x04,0x08,0x10}  // > (index 38)
};

static int glyphIndex(char c) {
    if (c >= 'A' && c <= 'Z') return c - 'A';
    if (c >= 'a' && c <= 'z') return c - 'a';
    if (c >= '0' && c <= '9') return 26 + (c - '0');
    if (c == '+') return 36;
    if (c == '-') return 37;
    if (c == '>') return 38;
    return -1;
}

static inline bool inBounds(int x, int y, int z) {
    return x >= 0 && x < WORLD_X && y >= 0 && y < WORLD_Y && z >= 0 && z < WORLD_Z;
}

static inline bool isSolidAt(int x, int y, int z) {
    if (!inBounds(x, y, z)) return false;
    return world[x][y][z] != BLOCK_AIR;
}

static void placeTree(int tx, int baseY, int tz) {
    for (int h = 0; h < 4; h++) {
        if (inBounds(tx, baseY + h, tz)) {
            world[tx][baseY + h][tz] = BLOCK_WOOD;
        }
    }
    for (int ly = baseY + 3; ly <= baseY + 5; ly++) {
        int radius = (ly == baseY + 5) ? 1 : 2;
        for (int lx = tx - radius; lx <= tx + radius; lx++) {
            for (int lz = tz - radius; lz <= tz + radius; lz++) {
                if (lx == tx && lz == tz && ly <= baseY + 3) continue;
                if (abs(lx - tx) == 2 && abs(lz - tz) == 2 && ly == baseY + 4) continue;
                if (inBounds(lx, ly, lz) && world[lx][ly][lz] == BLOCK_AIR) {
                    world[lx][ly][lz] = BLOCK_LEAVES;
                }
            }
        }
    }
}

static void generateWorld() {
    memset(world, 0, sizeof(world));

    for (int x = 0; x < WORLD_X; x++) {
        for (int z = 0; z < WORLD_Z; z++) {
            float wave = sinf(x * 0.28f) * 1.6f + cosf(z * 0.28f) * 1.6f + sinf((x + z) * 0.16f) * 1.1f;
            int height = 4 + (int)floorf(wave + 0.5f);
            if (height < 2) height = 2;
            if (height > 8) height = 8;

            for (int y = 0; y <= height; y++) {
                if (y <= height - 3) {
                    world[x][y][z] = BLOCK_STONE;
                } else if (y < height) {
                    world[x][y][z] = BLOCK_DIRT;
                } else {
                    world[x][y][z] = BLOCK_GRASS;
                }
            }
        }
    }

    // Small starter brick & wood cottage near spawn
    for (int x = 15; x <= 19; x++) {
        for (int z = 14; z <= 18; z++) {
            int floorY = 4;
            for (int y = 0; y <= floorY; y++) {
                world[x][y][z] = (y == floorY) ? BLOCK_WOOD : BLOCK_STONE;
            }
            for (int y = floorY + 1; y <= floorY + 3; y++) {
                bool wall = (x == 15 || x == 19 || z == 14 || z == 18);
                bool door = (x == 15 && z == 16 && y <= floorY + 2);
                if (wall && !door) {
                    world[x][y][z] = (y == floorY + 3) ? BLOCK_WOOD : BLOCK_BRICK;
                } else {
                    world[x][y][z] = BLOCK_AIR;
                }
            }
            world[x][floorY + 4][z] = BLOCK_WOOD;
        }
    }
    world[17][5][16] = BLOCK_GOLD;

    // Trees
    int treeCoords[4][2] = { {4, 5}, {6, 18}, {19, 5}, {10, 19} };
    for (int i = 0; i < 4; i++) {
        int tx = treeCoords[i][0];
        int tz = treeCoords[i][1];
        int topY = 1;
        for (int y = WORLD_Y - 1; y >= 0; y--) {
            if (world[tx][y][tz] != BLOCK_AIR) {
                topY = y + 1;
                break;
            }
        }
        placeTree(tx, topY, tz);
    }

    // Place player safely above terrain at center
    playerX = 12.5f;
    playerZ = 12.5f;
    int groundY = 1;
    for (int y = WORLD_Y - 1; y >= 0; y--) {
        if (world[(int)playerX][y][(int)playerZ] != BLOCK_AIR) {
            groundY = y + 1;
            break;
        }
    }
    playerY = (float)groundY + 0.1f;
    velY = 0.0f;
    yawDeg = 35.0f;
    pitchDeg = -10.0f;
    isGrounded = false;
    isPaused = false;
    pauseSelection = 0;
}

static bool playerCollides(float px, float py, float pz) {
    const float r = 0.28f;
    const float h = 1.65f;

    int minX = (int)floorf(px - r);
    int maxX = (int)floorf(px + r);
    int minY = (int)floorf(py);
    int maxY = (int)floorf(py + h);
    int minZ = (int)floorf(pz - r);
    int maxZ = (int)floorf(pz + r);

    if (minX < 0 || maxX >= WORLD_X || minZ < 0 || maxZ >= WORLD_Z || minY < 0) {
        return true;
    }

    for (int x = minX; x <= maxX; x++) {
        for (int y = minY; y <= maxY; y++) {
            for (int z = minZ; z <= maxZ; z++) {
                if (isSolidAt(x, y, z)) return true;
            }
        }
    }
    return false;
}

static void getLookDir(float *dx, float *dy, float *dz) {
    float yr = yawDeg * (M_PI / 180.0f);
    float pr = pitchDeg * (M_PI / 180.0f);
    float cp = cosf(pr);
    *dx = sinf(yr) * cp;
    *dy = sinf(pr);
    *dz = -cosf(yr) * cp;
}

static void updateTargetBlock() {
    float dx, dy, dz;
    getLookDir(&dx, &dy, &dz);

    float eyeX = playerX;
    float eyeY = playerY + 1.48f;
    float eyeZ = playerZ;

    hasTarget = false;
    int lastX = (int)floorf(eyeX);
    int lastY = (int)floorf(eyeY);
    int lastZ = (int)floorf(eyeZ);

    for (float t = 0.2f; t <= 5.5f; t += 0.05f) {
        int bx = (int)floorf(eyeX + dx * t);
        int by = (int)floorf(eyeY + dy * t);
        int bz = (int)floorf(eyeZ + dz * t);

        if (!inBounds(bx, by, bz)) break;

        if (world[bx][by][bz] != BLOCK_AIR) {
            hasTarget = true;
            targetX = bx;
            targetY = by;
            targetZ = bz;
            placeX = lastX;
            placeY = lastY;
            placeZ = lastZ;
            return;
        }
        lastX = bx;
        lastY = by;
        lastZ = bz;
    }
}

static void shadeColor(u8 type, int face, u8 *r, u8 *g, u8 *b) {
    RGB base = BLOCK_COLORS[type];
    // Grass block uses brown dirt on sides/bottom
    if (type == BLOCK_GRASS && face != 2) {
        base = BLOCK_COLORS[BLOCK_DIRT];
    }

    int scale = 100;
    if (face == 2) scale = 100;      // +Y top
    else if (face == 3) scale = 52;  // -Y bottom
    else if (face == 0 || face == 1) scale = 82; // +Z / -Z
    else scale = 68;                 // +X / -X

    *r = (u8)((base.r * scale) / 100);
    *g = (u8)((base.g * scale) / 100);
    *b = (u8)((base.b * scale) / 100);
}

static void drawWorld() {
    for (int x = 0; x < WORLD_X; x++) {
        for (int z = 0; z < WORLD_Z; z++) {
            u16 colFaces = 0;
            for (int y = 0; y < WORLD_Y; y++) {
                if (world[x][y][z] == BLOCK_AIR) continue;
                if (!isSolidAt(x, y, z + 1)) colFaces++;
                if (!isSolidAt(x, y, z - 1)) colFaces++;
                if (!isSolidAt(x, y + 1, z)) colFaces++;
                if (!isSolidAt(x, y - 1, z)) colFaces++;
                if (!isSolidAt(x + 1, y, z)) colFaces++;
                if (!isSolidAt(x - 1, y, z)) colFaces++;
            }
            if (colFaces == 0) continue;

            GX_Begin(GX_QUADS, GX_VTXFMT0, (u16)(colFaces * 4));

            float fx0 = (float)x, fx1 = (float)(x + 1);
            float fz0 = (float)z, fz1 = (float)(z + 1);

            for (int y = 0; y < WORLD_Y; y++) {
                u8 type = world[x][y][z];
                if (type == BLOCK_AIR) continue;

                float fy0 = (float)y, fy1 = (float)(y + 1);
                u8 r, g, b;

                // +Z front
                if (!isSolidAt(x, y, z + 1)) {
                    shadeColor(type, 0, &r, &g, &b);
                    GX_Position3f32(fx0, fy0, fz1); GX_Color4u8(r, g, b, 255);
                    GX_Position3f32(fx1, fy0, fz1); GX_Color4u8(r, g, b, 255);
                    GX_Position3f32(fx1, fy1, fz1); GX_Color4u8(r, g, b, 255);
                    GX_Position3f32(fx0, fy1, fz1); GX_Color4u8(r, g, b, 255);
                }
                // -Z back
                if (!isSolidAt(x, y, z - 1)) {
                    shadeColor(type, 1, &r, &g, &b);
                    GX_Position3f32(fx1, fy0, fz0); GX_Color4u8(r, g, b, 255);
                    GX_Position3f32(fx0, fy0, fz0); GX_Color4u8(r, g, b, 255);
                    GX_Position3f32(fx0, fy1, fz0); GX_Color4u8(r, g, b, 255);
                    GX_Position3f32(fx1, fy1, fz0); GX_Color4u8(r, g, b, 255);
                }
                // +Y top
                if (!isSolidAt(x, y + 1, z)) {
                    shadeColor(type, 2, &r, &g, &b);
                    GX_Position3f32(fx0, fy1, fz1); GX_Color4u8(r, g, b, 255);
                    GX_Position3f32(fx1, fy1, fz1); GX_Color4u8(r, g, b, 255);
                    GX_Position3f32(fx1, fy1, fz0); GX_Color4u8(r, g, b, 255);
                    GX_Position3f32(fx0, fy1, fz0); GX_Color4u8(r, g, b, 255);
                }
                // -Y bottom
                if (!isSolidAt(x, y - 1, z)) {
                    shadeColor(type, 3, &r, &g, &b);
                    GX_Position3f32(fx0, fy0, fz0); GX_Color4u8(r, g, b, 255);
                    GX_Position3f32(fx1, fy0, fz0); GX_Color4u8(r, g, b, 255);
                    GX_Position3f32(fx1, fy0, fz1); GX_Color4u8(r, g, b, 255);
                    GX_Position3f32(fx0, fy0, fz1); GX_Color4u8(r, g, b, 255);
                }
                // +X right
                if (!isSolidAt(x + 1, y, z)) {
                    shadeColor(type, 4, &r, &g, &b);
                    GX_Position3f32(fx1, fy0, fz1); GX_Color4u8(r, g, b, 255);
                    GX_Position3f32(fx1, fy0, fz0); GX_Color4u8(r, g, b, 255);
                    GX_Position3f32(fx1, fy1, fz0); GX_Color4u8(r, g, b, 255);
                    GX_Position3f32(fx1, fy1, fz1); GX_Color4u8(r, g, b, 255);
                }
                // -X left
                if (!isSolidAt(x - 1, y, z)) {
                    shadeColor(type, 5, &r, &g, &b);
                    GX_Position3f32(fx0, fy0, fz0); GX_Color4u8(r, g, b, 255);
                    GX_Position3f32(fx0, fy0, fz1); GX_Color4u8(r, g, b, 255);
                    GX_Position3f32(fx0, fy1, fz1); GX_Color4u8(r, g, b, 255);
                    GX_Position3f32(fx0, fy1, fz0); GX_Color4u8(r, g, b, 255);
                }
            }

            GX_End();
        }
    }
}

static void drawTargetOutline() {
    if (!hasTarget) return;

    float x0 = (float)targetX - 0.01f, x1 = (float)(targetX + 1) + 0.01f;
    float y0 = (float)targetY - 0.01f, y1 = (float)(targetY + 1) + 0.01f;
    float z0 = (float)targetZ - 0.01f, z1 = (float)(targetZ + 1) + 0.01f;

    GX_SetLineWidth(12, GX_TO_ZERO);
    GX_Begin(GX_LINES, GX_VTXFMT0, 24);
        // Bottom square
        GX_Position3f32(x0, y0, z0); GX_Color4u8(20, 20, 20, 255);
        GX_Position3f32(x1, y0, z0); GX_Color4u8(20, 20, 20, 255);
        GX_Position3f32(x1, y0, z0); GX_Color4u8(20, 20, 20, 255);
        GX_Position3f32(x1, y0, z1); GX_Color4u8(20, 20, 20, 255);
        GX_Position3f32(x1, y0, z1); GX_Color4u8(20, 20, 20, 255);
        GX_Position3f32(x0, y0, z1); GX_Color4u8(20, 20, 20, 255);
        GX_Position3f32(x0, y0, z1); GX_Color4u8(20, 20, 20, 255);
        GX_Position3f32(x0, y0, z0); GX_Color4u8(20, 20, 20, 255);
        // Top square
        GX_Position3f32(x0, y1, z0); GX_Color4u8(20, 20, 20, 255);
        GX_Position3f32(x1, y1, z0); GX_Color4u8(20, 20, 20, 255);
        GX_Position3f32(x1, y1, z0); GX_Color4u8(20, 20, 20, 255);
        GX_Position3f32(x1, y1, z1); GX_Color4u8(20, 20, 20, 255);
        GX_Position3f32(x1, y1, z1); GX_Color4u8(20, 20, 20, 255);
        GX_Position3f32(x0, y1, z1); GX_Color4u8(20, 20, 20, 255);
        GX_Position3f32(x0, y1, z1); GX_Color4u8(20, 20, 20, 255);
        GX_Position3f32(x0, y1, z0); GX_Color4u8(20, 20, 20, 255);
        // Verticals
        GX_Position3f32(x0, y0, z0); GX_Color4u8(20, 20, 20, 255);
        GX_Position3f32(x0, y1, z0); GX_Color4u8(20, 20, 20, 255);
        GX_Position3f32(x1, y0, z0); GX_Color4u8(20, 20, 20, 255);
        GX_Position3f32(x1, y1, z0); GX_Color4u8(20, 20, 20, 255);
        GX_Position3f32(x1, y0, z1); GX_Color4u8(20, 20, 20, 255);
        GX_Position3f32(x1, y1, z1); GX_Color4u8(20, 20, 20, 255);
        GX_Position3f32(x0, y0, z1); GX_Color4u8(20, 20, 20, 255);
        GX_Position3f32(x0, y1, z1); GX_Color4u8(20, 20, 20, 255);
    GX_End();
}

static void drawQuad2D(float x, float y, float w, float h, u8 r, u8 g, u8 b, u8 a) {
    GX_Begin(GX_QUADS, GX_VTXFMT0, 4);
        GX_Position3f32(x,     y,     0.0f); GX_Color4u8(r, g, b, a);
        GX_Position3f32(x + w, y,     0.0f); GX_Color4u8(r, g, b, a);
        GX_Position3f32(x + w, y + h, 0.0f); GX_Color4u8(r, g, b, a);
        GX_Position3f32(x,     y + h, 0.0f); GX_Color4u8(r, g, b, a);
    GX_End();
}

static void drawText2D(float x, float y, float scale, const char *str, u8 r, u8 g, u8 b) {
    float cx = x;
    for (int i = 0; str[i] != '\0'; i++) {
        int gi = glyphIndex(str[i]);
        if (gi >= 0) {
            for (int row = 0; row < 7; row++) {
                u8 bits = FONT_5X7[gi][row];
                for (int col = 0; col < 5; col++) {
                    if (bits & (1 << (4 - col))) {
                        drawQuad2D(cx + col * scale, y + row * scale, scale, scale, r, g, b, 255);
                    }
                }
            }
        }
        cx += 6.0f * scale;
    }
}

static void drawHUD(f32 screenW, f32 screenH) {
    // Center crosshair
    float cx = screenW * 0.5f;
    float cy = screenH * 0.5f;
    drawQuad2D(cx - 8.0f, cy - 1.5f, 16.0f, 3.0f, 255, 255, 255, 220);
    drawQuad2D(cx - 1.5f, cy - 8.0f, 3.0f, 16.0f, 255, 255, 255, 220);

    // Selected block label top-left
    drawQuad2D(16.0f, 16.0f, 168.0f, 32.0f, 15, 23, 42, 180);
    drawText2D(24.0f, 24.0f, 2.5f, BLOCK_NAMES[selectedBlock], 248, 250, 252);

    // Hotbar at bottom center (blocks 1..7)
    int numSlots = BLOCK_COUNT - 1;
    float slotSize = 36.0f;
    float gap = 6.0f;
    float totalW = numSlots * slotSize + (numSlots - 1) * gap;
    float startX = (screenW - totalW) * 0.5f;
    float barY = screenH - slotSize - 22.0f;

    drawQuad2D(startX - 8.0f, barY - 8.0f, totalW + 16.0f, slotSize + 16.0f, 15, 23, 42, 185);

    for (int i = 0; i < numSlots; i++) {
        u8 btype = (u8)(i + 1);
        float sx = startX + i * (slotSize + gap);
        if (btype == selectedBlock) {
            drawQuad2D(sx - 3.0f, barY - 3.0f, slotSize + 6.0f, slotSize + 6.0f, 255, 255, 255, 255);
        }
        RGB c = BLOCK_COLORS[btype];
        drawQuad2D(sx, barY, slotSize, slotSize, c.r, c.g, c.b, 255);
    }

    if (isPaused) {
        drawQuad2D(0.0f, 0.0f, screenW, screenH, 10, 15, 28, 150);

        float mw = 260.0f;
        float mh = 150.0f;
        float mx = (screenW - mw) * 0.5f;
        float my = (screenH - mh) * 0.5f;

        drawQuad2D(mx, my, mw, mh, 15, 23, 42, 235);
        drawText2D(mx + 82.0f, my + 20.0f, 3.0f, "PAUSED", 248, 250, 252);

        if (pauseSelection == 0) {
            drawQuad2D(mx + 26.0f, my + 58.0f, mw - 52.0f, 30.0f, 56, 189, 248, 90);
            drawText2D(mx + 42.0f, my + 65.0f, 2.5f, "> RESUME", 255, 255, 255);
            drawText2D(mx + 60.0f, my + 104.0f, 2.5f, "RESET WORLD", 180, 192, 210);
        } else {
            drawQuad2D(mx + 26.0f, my + 97.0f, mw - 52.0f, 30.0f, 56, 189, 248, 90);
            drawText2D(mx + 60.0f, my + 65.0f, 2.5f, "RESUME", 180, 192, 210);
            drawText2D(mx + 42.0f, my + 104.0f, 2.5f, "> RESET WORLD", 255, 255, 255);
        }
    }
}

int main(int argc, char **argv) {
    VIDEO_Init();
    WPAD_Init();
    WPAD_SetDataFormat(WPAD_CHAN_0, WPAD_FMT_BTNS_ACC_IR);

    rmode = VIDEO_GetPreferredMode(NULL);

    frameBuffer[0] = MEM_K0_TO_K1(SYS_AllocateFramebuffer(rmode));
    frameBuffer[1] = MEM_K0_TO_K1(SYS_AllocateFramebuffer(rmode));

    VIDEO_Configure(rmode);
    VIDEO_SetNextFramebuffer(frameBuffer[0]);
    VIDEO_SetBlack(FALSE);
    VIDEO_Flush();
    VIDEO_WaitVSync();
    if (rmode->viTVMode & VI_NON_INTERLACE) VIDEO_WaitVSync();

    // Allocate 32-byte aligned FIFO buffer for GX GPU
    gp_fifo = memalign(32, FIFO_SIZE);
    if (!gp_fifo) return 0;
    memset(gp_fifo, 0, FIFO_SIZE);

    GX_Init(gp_fifo, FIFO_SIZE);

    GXColor background = { 135, 206, 235, 255 }; // Sky Blue
    GX_SetCopyClear(background, 0x00ffffff);

    GX_SetViewport(0, 0, rmode->fbWidth, rmode->efbHeight, 0, 1);
    f32 yscale = GX_GetYScaleFactor(rmode->efbHeight, rmode->xfbHeight);
    u32 xfbHeight = GX_SetDispCopyYScale(yscale);
    GX_SetScissor(0, 0, rmode->fbWidth, rmode->efbHeight);
    GX_SetDispCopySrc(0, 0, rmode->fbWidth, rmode->efbHeight);
    GX_SetDispCopyDst(rmode->fbWidth, xfbHeight);
    GX_SetCopyFilter(rmode->aa, rmode->sample_pattern, GX_TRUE, rmode->vfilter);
    GX_SetFieldMode(rmode->field_rendering, ((rmode->viHeight == 2 * rmode->xfbHeight) ? GX_ENABLE : GX_DISABLE));

    if (rmode->aa) {
        GX_SetPixelFmt(GX_PF_RGB565_Z16, GX_ZC_LINEAR);
    } else {
        GX_SetPixelFmt(GX_PF_RGB8_Z24, GX_ZC_LINEAR);
    }

    GX_SetCullMode(GX_CULL_NONE);
    GX_CopyDisp(frameBuffer[0], GX_TRUE);
    GX_SetDispCopyGamma(GX_GM_1_0);

    GX_SetNumChans(1);
    GX_SetNumTevStages(1);
    GX_SetTevOp(GX_TEVSTAGE0, GX_PASSCLR);
    GX_SetTevOrder(GX_TEVSTAGE0, GX_TEXCOORDNULL, GX_TEXMAP_NULL, GX_COLOR0A0);

    GX_ClearVtxDesc();
    GX_SetVtxDesc(GX_VA_POS, GX_DIRECT);
    GX_SetVtxDesc(GX_VA_CLR0, GX_DIRECT);
    GX_SetVtxAttrFmt(GX_VTXFMT0, GX_VA_POS, GX_POS_XYZ, GX_F32, 0);
    GX_SetVtxAttrFmt(GX_VTXFMT0, GX_VA_CLR0, GX_CLR_RGBA, GX_RGBA8, 0);
    GX_InvVtxCache();
    GX_InvalidateTexAll();

    // Allocate proper Mtx44 matrices (fixing the uninitialized MtxP pointer crash!)
    Mtx44 perspective;
    Mtx44 ortho;
    f32 w = (f32)rmode->fbWidth;
    f32 h = (f32)rmode->efbHeight;
    guPerspective(perspective, 65.0f, w / h, 0.1f, 200.0f);
    guOrtho(ortho, 0.0f, h, 0.0f, w, 0.0f, 100.0f);

    int fbIndex = 0;
    generateWorld();

    while (1) {
        WPAD_ScanPads();
        u32 pressed = WPAD_ButtonsDown(0);
        u32 held = WPAD_ButtonsHeld(0);
        WPADData *wd = WPAD_Data(0);

        if (pressed & WPAD_BUTTON_HOME) break;

        if (pressed & WPAD_BUTTON_PLUS) {
            isPaused = !isPaused;
            pauseSelection = 0;
        }

        if (isPaused) {
            if (pressed & (WPAD_BUTTON_UP | WPAD_BUTTON_DOWN)) {
                pauseSelection = !pauseSelection;
            }
            if (pressed & WPAD_BUTTON_A) {
                if (pauseSelection == 0) {
                    isPaused = false;
                } else {
                    generateWorld();
                }
            }
        } else {
            bool hasNunchuk = (wd != NULL && wd->exp.type == WPAD_EXP_NUNCHUK);

            // Cycle block material: 1, -, or Nunchuk C
            if ((pressed & WPAD_BUTTON_1) || (pressed & WPAD_BUTTON_MINUS) ||
                (hasNunchuk && (pressed & WPAD_NUNCHUK_BUTTON_C))) {
                selectedBlock++;
                if (selectedBlock >= BLOCK_COUNT) selectedBlock = BLOCK_GRASS;
            }

            // Look rotation (D-pad when Nunchuk present, or D-pad Left/Right + 1/IR)
            float forwardInput = 0.0f;
            float strafeInput = 0.0f;

            if (hasNunchuk) {
                float sx = ((float)wd->exp.nunchuk.js.pos.x - (float)wd->exp.nunchuk.js.center.x) / 100.0f;
                float sy = ((float)wd->exp.nunchuk.js.pos.y - (float)wd->exp.nunchuk.js.center.y) / 100.0f;
                if (fabsf(sx) > 0.18f) strafeInput = sx;
                if (fabsf(sy) > 0.18f) forwardInput = sy;

                if (held & WPAD_BUTTON_LEFT)  yawDeg -= 2.6f;
                if (held & WPAD_BUTTON_RIGHT) yawDeg += 2.6f;
                if (held & WPAD_BUTTON_UP)    pitchDeg += 2.0f;
                if (held & WPAD_BUTTON_DOWN)  pitchDeg -= 2.0f;
            } else {
                // Wii Remote only mode: D-pad moves/turns, hold B? No, B breaks blocks.
                // Up/Down walks forward/back, Left/Right turns, IR Y pitches if valid
                if (held & WPAD_BUTTON_UP)    forwardInput = 1.0f;
                if (held & WPAD_BUTTON_DOWN)  forwardInput = -1.0f;
                if (held & WPAD_BUTTON_LEFT)  yawDeg -= 2.6f;
                if (held & WPAD_BUTTON_RIGHT) yawDeg += 2.6f;
            }

            if (wd != NULL && wd->ir.valid) {
                // Gentle IR pitch assist when pointing Wii Remote
                float normY = (wd->ir.y / (float)rmode->efbHeight) - 0.5f;
                if (fabsf(normY) > 0.15f) {
                    pitchDeg -= normY * 2.4f;
                }
            }

            if (pitchDeg > 80.0f) pitchDeg = 80.0f;
            if (pitchDeg < -80.0f) pitchDeg = -80.0f;

            float yawRad = yawDeg * (M_PI / 180.0f);
            float fwdX = sinf(yawRad);
            float fwdZ = -cosf(yawRad);
            float rightX = cosf(yawRad);
            float rightZ = sinf(yawRad);

            const float moveSpeed = 0.11f;
            float moveX = (fwdX * forwardInput + rightX * strafeInput) * moveSpeed;
            float moveZ = (fwdZ * forwardInput + rightZ * strafeInput) * moveSpeed;

            if (!playerCollides(playerX + moveX, playerY, playerZ)) {
                playerX += moveX;
            }
            if (!playerCollides(playerX, playerY, playerZ + moveZ)) {
                playerZ += moveZ;
            }

            // Jump: Button 2 or Nunchuk Z
            bool jumpPressed = (pressed & WPAD_BUTTON_2) || (hasNunchuk && (pressed & WPAD_NUNCHUK_BUTTON_Z));
            if (jumpPressed && isGrounded) {
                velY = 0.25f;
                isGrounded = false;
            }

            // Gravity & vertical collision
            velY -= 0.016f;
            if (velY < -0.55f) velY = -0.55f;

            if (!playerCollides(playerX, playerY + velY, playerZ)) {
                playerY += velY;
                isGrounded = false;
            } else {
                if (velY < 0.0f) isGrounded = true;
                velY = 0.0f;
            }

            updateTargetBlock();

            // Break block with B
            if ((pressed & WPAD_BUTTON_B) && hasTarget && targetY > 0) {
                world[targetX][targetY][targetZ] = BLOCK_AIR;
                updateTargetBlock();
            }

            // Place block with A
            if ((pressed & WPAD_BUTTON_A) && hasTarget && inBounds(placeX, placeY, placeZ)) {
                if (world[placeX][placeY][placeZ] == BLOCK_AIR) {
                    world[placeX][placeY][placeZ] = selectedBlock;
                    if (playerCollides(playerX, playerY, playerZ)) {
                        world[placeX][placeY][placeZ] = BLOCK_AIR;
                    }
                    updateTargetBlock();
                }
            }
        }

        // 3D Render Pass
        GX_LoadProjectionMtx(perspective, GX_PERSPECTIVE);
        GX_SetZMode(GX_TRUE, GX_LEQUAL, GX_TRUE);
        GX_SetBlendMode(GX_BM_NONE, GX_BL_ONE, GX_BL_ZERO, GX_LO_CLEAR);

        float dx, dy, dz;
        getLookDir(&dx, &dy, &dz);

        Mtx view;
        guVector camPos = { playerX, playerY + 1.48f, playerZ };
        guVector camTarget = { playerX + dx, playerY + 1.48f + dy, playerZ + dz };
        guVector camUp = { 0.0f, 1.0f, 0.0f };
        guLookAt(view, &camPos, &camUp, &camTarget);
        GX_LoadPosMtxImm(view, GX_PNMTX0);

        drawWorld();
        drawTargetOutline();

        // 2D Orthographic HUD Pass
        GX_LoadProjectionMtx(ortho, GX_ORTHOGRAPHIC);
        Mtx hudMtx;
        guMtxIdentity(hudMtx);
        GX_LoadPosMtxImm(hudMtx, GX_PNMTX0);
        GX_SetZMode(GX_FALSE, GX_ALWAYS, GX_FALSE);
        GX_SetBlendMode(GX_BM_BLEND, GX_BL_SRCALPHA, GX_BL_INVSRCALPHA, GX_LO_CLEAR);

        drawHUD(w, h);

        GX_CopyDisp(frameBuffer[fbIndex], GX_TRUE);
        GX_DrawDone();

        VIDEO_SetNextFramebuffer(frameBuffer[fbIndex]);
        VIDEO_Flush();
        VIDEO_WaitVSync();
        fbIndex ^= 1;
    }

    return 0;
}
