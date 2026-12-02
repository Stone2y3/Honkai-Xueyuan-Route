# 敌方机群贴图

这组贴图用于后续“空域历史投影”玩法验证。机体统一朝向右侧（东），渲染时可围绕中心旋转。

| 文件 | 机型 | 画布 | 建议显示尺寸 |
| --- | --- | ---: | ---: |
| `f-86-sabre.png` | F-86 佩刀 | 128 × 128 | 64 × 64 |
| `f-84-thunderjet.png` | F-84 雷电喷气 | 128 × 128 | 68 × 68 |
| `b-29-superfortress.png` | B-29 超级堡垒 | 128 × 128 | 96 × 96 |
| `enemy-aircraft-preview.png` | 三机预览图 | 1152 × 384 | 不用于游戏 |

三张单体贴图均为透明背景、硬像素边缘，无文字和真实军队徽记。`enemies.json` 记录了显示尺寸和碰撞半径。

重新生成：

```powershell
node scripts/generate-enemy-sprites.cjs
```
