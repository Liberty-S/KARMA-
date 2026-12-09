/* =====================================================================
 * world.js —— 地图数据与碰撞检测
 * 定义建筑/障碍物/民兵巡逻点；负责碰撞与视线检测、角色贴墙滑行、摧毁建筑生成废墟。
 * ===================================================================== */
// 地图数据、碰撞与视线。建筑被摧毁后不再阻挡移动与视线（玩家会因此失去掩体）。
(function () {
  const C = K.CFG, U = K.U;
  // 8 座建筑：每项为 [x, y, 宽, 高, 类型]；类型 house=民房 / depot=仓库
  const BUILDINGS = [
    [740, 110, 110, 80, 'house'], [930, 80, 120, 90, 'depot'], [1120, 150, 100, 90, 'house'],
    [770, 270, 100, 80, 'depot'], [940, 250, 100, 70, 'house'], [760, 470, 120, 90, 'depot'],
    [950, 490, 110, 100, 'house'], [1130, 420, 90, 100, 'house']
  ];
  // 8 个障碍物（混凝土/沙袋）：每项为 [x, y, 宽, 高]
  const OBSTACLES = [
    [300, 190, 28, 130], [300, 410, 28, 130], [450, 300, 44, 120], [560, 140, 100, 24],
    [560, 556, 100, 24], [620, 330, 24, 60], [200, 120, 60, 24], [200, 576, 60, 24]
  ];
  const World = {
    W: C.W, H: C.H, buildings: [], obstacles: [],
    // 民兵巡逻点（均位于建筑之间的空地）
    posts: [[900, 220], [1085, 210], [1015, 400], [900, 400], [720, 400], [700, 230], [1130, 300],
    [910, 620], [1090, 620], [1180, 590], [700, 560], [830, 420], [820, 230], [1180, 100]],

    // 重置：从定义数组重建建筑/障碍物对象（每次开局或读档时调用）
    reset() {
      this.buildings = BUILDINGS.map((b, i) => ({
        id: i, x: b[0], y: b[1], w: b[2], h: b[3], kind: b[4],
        destroyed: false, isTarget: false, plant: 0, fuse: 0, beepT: 0
      }));
      this.obstacles = OBSTACLES.map((o) => ({ x: o[0], y: o[1], w: o[2], h: o[3] }));
      if (K.Barracks) K.Barracks.reset();
    },
    // 标记哪些建筑是本次任务目标，并清除所有建筑的安放/引信状态
    setTargets(ids) {
      for (const b of this.buildings) { b.isTarget = ids.includes(b.id); b.plant = 0; b.fuse = 0; }
    },
    // 返回所有“实心”障碍物：障碍物 + 未被摧毁的建筑（碰撞检测遍历用）
    solids() {
      const out = this.obstacles.slice();
      for (const b of this.buildings) if (!b.destroyed) out.push(b);
      return out;
    },
    // 判断一个圆（圆心 x,y 半径 r）是否碰到任何实心物
    hitsWall(x, y, r) {
      for (const o of this.obstacles) if (U.circleRect(x, y, r, o)) return true;
      for (const b of this.buildings) if (!b.destroyed && U.circleRect(x, y, r, b)) return true;
      return false;
    },
    // 检查两个位置之间是否存在可通行的直线路径
    canMoveSegment(x1, y1, x2, y2, r) {

      const distance = Math.hypot(x2 - x1, y2 - y1);

      const steps = Math.max(
        1,
        Math.ceil(distance / Math.max(4, r * 0.5))
      );

      for (let i = 1; i <= steps; i++) {

        const t = i / steps;

        const x = x1 + (x2 - x1) * t;
        const y = y1 + (y2 - y1) * t;

        if (!this.canSpiritOccupy(x, y, r)) {
          return false;
        }
      }

      return true;
    },
    // 判断怨灵是否能够占据指定位置
    canSpiritOccupy(x, y, r) {

      // 地图边界检测
      if (
        x < r ||
        y < r ||
        x > this.W - r ||
        y > this.H - r
      ) return false;

      // 建筑和普通障碍物
      if (this.hitsWall(x, y, r + 2)) {
        return false;
      }

      // 防御设施碰撞检测
      if (
        K.Structs &&
        typeof K.Structs.blocks === 'function' &&
        K.Structs.blocks(x, y, r, x, y)
      ) return false;

      // 军营碰撞检测
      if (
        K.Barracks &&
        typeof K.Barracks.blocks === 'function' &&
        K.Barracks.blocks(x, y, r, x, y)
      ) return false;

      return true;
    },
    // A* 寻路：返回由世界坐标组成的路径节点
findPath(startX, startY, targetX, targetY, r, cellSize = 24) {

    const cols = Math.ceil(this.W / cellSize);
    const rows = Math.ceil(this.H / cellSize);
    const total = cols * rows;

    const getId = (x, y) => y * cols + x;

    const getCenter = (x, y) => ({
        x: U.clamp(
            (x + 0.5) * cellSize,
            r,
            this.W - r
        ),
        y: U.clamp(
            (y + 0.5) * cellSize,
            r,
            this.H - r
        )
    });

    const getCell = (x, y) => ({
        x: U.clamp(
            Math.floor(x / cellSize),
            0,
            cols - 1
        ),
        y: U.clamp(
            Math.floor(y / cellSize),
            0,
            rows - 1
        )
    });

    // 判断网格是否可以通行
    const walkable = (x, y) => {

        if (
            x < 0 || y < 0 ||
            x >= cols || y >= rows
        ) return false;

        const p = getCenter(x, y);

        return this.canSpiritOccupy(p.x, p.y, r);
    };

    // 找到距离目标最近的可通行网格
    const nearestWalkable = (x, y) => {

        const c = getCell(x, y);

        for (let radius = 0; radius <= 8; radius++) {

            for (let dy = -radius; dy <= radius; dy++) {
                for (let dx = -radius; dx <= radius; dx++) {

                    if (
                        Math.max(Math.abs(dx), Math.abs(dy))
                        !== radius
                    ) continue;

                    const nx = c.x + dx;
                    const ny = c.y + dy;

                    if (walkable(nx, ny)) {
                        return { x: nx, y: ny };
                    }
                }
            }

            if (radius === 0 && walkable(c.x, c.y)) {
                return c;
            }
        }

        return null;
    };

    const start = nearestWalkable(startX, startY);
    const goal = nearestWalkable(targetX, targetY);

    if (!start || !goal) return [];

    const startId = getId(start.x, start.y);
    const goalId = getId(goal.x, goal.y);

    if (startId === goalId) return [];

    const gScore = new Float64Array(total);
    gScore.fill(Infinity);

    const cameFrom = new Int32Array(total);
    cameFrom.fill(-1);

    const closed = new Uint8Array(total);

    const heuristic = (x, y) => {
        const dx = Math.abs(x - goal.x);
        const dy = Math.abs(y - goal.y);

        return Math.max(dx, dy) +
            (Math.SQRT2 - 1) * Math.min(dx, dy);
    };

    const open = [{
        x: start.x,
        y: start.y,
        id: startId,
        f: heuristic(start.x, start.y)
    }];

    gScore[startId] = 0;

    const directions = [
        [1, 0], [-1, 0],
        [0, 1], [0, -1],
        [1, 1], [1, -1],
        [-1, 1], [-1, -1]
    ];

    let found = false;

    while (open.length > 0) {

        // 取估价最低的节点
        open.sort((a, b) => b.f - a.f);

        const current = open.pop();

        if (closed[current.id]) continue;

        closed[current.id] = 1;

        if (current.id === goalId) {
            found = true;
            break;
        }

        for (const [dx, dy] of directions) {

            const nx = current.x + dx;
            const ny = current.y + dy;

            if (!walkable(nx, ny)) continue;

            // 禁止从墙角斜穿
            if (dx !== 0 && dy !== 0) {
                if (
                    !walkable(current.x + dx, current.y) ||
                    !walkable(current.x, current.y + dy)
                ) continue;
            }

            const nextId = getId(nx, ny);

            if (closed[nextId]) continue;

            const cost = dx !== 0 && dy !== 0
                ? Math.SQRT2
                : 1;

            const tentativeG =
                gScore[current.id] + cost;

            if (tentativeG >= gScore[nextId]) continue;

            cameFrom[nextId] = current.id;
            gScore[nextId] = tentativeG;

            open.push({
                x: nx,
                y: ny,
                id: nextId,
                f: tentativeG + heuristic(nx, ny)
            });
        }
    }

    if (!found) return [];

    // 从终点反向还原路径
    const path = [];

    let currentId = goalId;

    while (currentId !== startId && currentId !== -1) {

        const x = currentId % cols;
        const y = Math.floor(currentId / cols);

        path.push(getCenter(x, y));

        currentId = cameFrom[currentId];
    }

    if (currentId !== startId) return [];

    path.reverse();

    return path;
},
    // 判断某个点是否落在实心物内部（用于精确判定）
    wallAt(x, y) {
      for (const o of this.obstacles) if (U.pointInRect(x, y, o)) return true;
      for (const b of this.buildings) if (!b.destroyed && U.pointInRect(x, y, b)) return true;
      return false;
    },
    // 判断从(x1,y1)到(x2,y2)的线段是否被实心物挡住（用于视线/子弹判定）
    lineBlocked(x1, y1, x2, y2) {
      for (const o of this.obstacles) if (U.segRect(x1, y1, x2, y2, o)) return true;
      for (const b of this.buildings) if (!b.destroyed && U.segRect(x1, y1, x2, y2, b)) return true;
      return false;
    },
    // 分轴移动，贴墙滑行。ghost=true 时穿墙（幽灵）。
// 分轴移动，支持贴墙滑行和连续碰撞检测
moveCircle(e, dx, dy, ghost) {

    const r = e.r;
    const St = K.Structs;

    // 将较大的移动距离拆成多个小步
    const steps = Math.max(
        1,
        Math.ceil(
            Math.max(Math.abs(dx), Math.abs(dy)) /
            Math.max(2, r * 0.5)
        )
    );

    const stepX = dx / steps;
    const stepY = dy / steps;

    for (let i = 0; i < steps; i++) {

        // X 轴移动
        const nx = U.clamp(
            e.x + stepX,
            r,
            this.W - r
        );

        if (
            ghost ||
            (
                !this.hitsWall(nx, e.y, r) &&
                !St.blocks(nx, e.y, r, e.x, e.y) &&
                !K.Barracks.blocks(nx, e.y, r, e.x, e.y)
            )
        ) {
            e.x = nx;
        }

        // Y 轴移动
        const ny = U.clamp(
            e.y + stepY,
            r,
            this.H - r
        );

        if (
            ghost ||
            (
                !this.hitsWall(e.x, ny, r) &&
                !St.blocks(e.x, ny, r, e.x, e.y) &&
                !K.Barracks.blocks(e.x, ny, r, e.x, e.y)
            )
        ) {
            e.y = ny;
        }
    }
},
    // 计算点到矩形边界的最短距离
    distToRect(x, y, b) {
      const nx = U.clamp(x, b.x, b.x + b.w), ny = U.clamp(y, b.y, b.y + b.h);
      return Math.hypot(x - nx, y - ny);
    },
    // 取矩形的中心点坐标
    center(b) { return { x: b.x + b.w / 2, y: b.y + b.h / 2 }; },
    // 摧毁建筑：标记为已毁、清除炸药状态，并生成废墟效果
    destroyBuilding(b) {
      if (b.destroyed) return;
      b.destroyed = true; b.fuse = 0; b.plant = 0;
      K.FX.rubble(b);
    }
  };
  K.World = World;
})();
