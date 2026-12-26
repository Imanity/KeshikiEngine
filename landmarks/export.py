"""逐座生成 Blender 模型与 GLB，写到 .cache/landmarks/。在仓库根目录运行：

blender --background --factory-startup --python-exit-code 1 --python landmarks/export.py -- tokyo-tower
"""

import runpy
import sys
from pathlib import Path

import bpy

FOLDER = Path(__file__).resolve().parent
# Blender 不把脚本所在的目录加入搜索路径
sys.path.insert(0, str(FOLDER))
for name in sys.argv[sys.argv.index("--") + 1 :]:
    # 去掉默认的方块与灯，也不留上一座的材质
    bpy.ops.wm.read_factory_settings(use_empty=True)
    runpy.run_path(str(FOLDER / f"{name}.py"), run_name="__main__")
