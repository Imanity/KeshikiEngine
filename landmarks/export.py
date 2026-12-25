"""逐座生成 Blender 模型与 GLB，写到 .cache/landmarks/。在仓库根目录运行：

blender --background --factory-startup --python-exit-code 1 --python landmarks/export.py -- tokyo-tower
"""

import runpy
import sys
from pathlib import Path

FOLDER = Path(__file__).resolve().parent
# Blender 不把脚本所在的目录加入搜索路径
sys.path.insert(0, str(FOLDER))
for name in sys.argv[sys.argv.index("--") + 1 :]:
    runpy.run_path(str(FOLDER / f"{name}.py"), run_name="__main__")
