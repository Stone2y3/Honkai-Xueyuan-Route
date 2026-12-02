# 游戏贴图

| 游戏文件 | 用户提供的原图 | 用途 |
| --- | --- | --- |
| `airframe-detail.png`、`flight-bed.png` | 像素方块飞行床四旋翼.png | 封面和空载停泊的四旋翼飞床 |
| `flight/*.webp` | 依据停泊飞床和主角步行贴图重绘 | 载人飞床，卫衣胸前印有 BUAA。八个朝向，每向七张独立透明动画帧，游戏版为 256 × 256 |
| `graduate.png` | 北航女孩像素步行三连帧.png | 主角。横向 3 帧，每帧 144 × 256 |
| `student.png` | 北航附中像素角色动作组.png | 蓝白学生 A。横向 3 帧，每帧 144 × 256 |
| `student-b.png` | 北航附中女生像素步行动画.png | 蓝白学生 B。横向 3 帧，每帧 144 × 256 |
| `aircraft/beijingOne.png`、`aircraft/beijingFive.png` | 参考北航照片重绘 | 北京一号与独立僚机北京五号 |
| `aircraft/f86.png`、`aircraft/f84.png`、`aircraft/b29.png` | 参考美国空军博物馆照片重绘 | 三种空中敌机 |
| `aircraft/p61.png` | 参考北航馆藏机重绘 | 关底黑寡妇 |

`js/assets.js` 管理图片路径，`js/art.js` 选择动画帧。修改图片后运行 `node scripts/package.cjs` 更新离线单文件。
