# 2.5D 敌方机群贴图

这里保存早期的八方向斜俯视贴图。当前游戏中的敌机使用 [十六方向飞行图集](../aircraft/README.md)。

每张 sprite sheet 横向排列八个朝向，顺序为：

`东、东南、南、西南、西、西北、北、东北`

单帧画布为 `256 × 256`，透明背景。机体具有可见侧壁、机翼厚度、投影、座舱玻璃高光和红白识别色，降低到建议显示尺寸后仍保持轮廓可读。

| 文件 | 机型 | 建议显示尺寸 |
| --- | --- | ---: |
| `f-86-sabre-8dir.png` | F-86 佩刀 | 76 × 76 |
| `f-84-thunderjet-8dir.png` | F-84 雷电喷气 | 80 × 80 |
| `b-29-superfortress-8dir.png` | B-29 超级堡垒 | 112 × 112 |
| `enemy-aircraft-2.5d-preview.png` | 三机型八方向预览 | 不用于游戏 |

重新生成：

```powershell
node scripts/generate-enemy-2.5d.cjs
```
