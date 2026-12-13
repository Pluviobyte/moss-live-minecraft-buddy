# 直接启动游戏并自动进本地服务器（不经过启动器界面）。参数取自启动器上次的启动命令（mc-argv.json，自己从启动器日志里抓，里面有登录令牌，别提交）。
# 用法：python3 开游戏.py [宽 高]   默认 1512×920，铺满屏幕
import json, os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))
argv = json.load(open(os.path.join(HERE, 'mc-argv.json')))['argv']
w, h = (sys.argv[1], sys.argv[2]) if len(sys.argv) > 2 else ('1512', '920')
argv[argv.index('--width') + 1] = w
argv[argv.index('--height') + 1] = h
log = open(os.path.join(HERE, '记录', 'game.log'), 'w')
subprocess.Popen(argv, cwd=os.environ.get('MC_DIR', os.path.expanduser('~/Library/Application Support/minecraft')), stdout=log, stderr=log, start_new_session=True)
print('游戏启动中')
