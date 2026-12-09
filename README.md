# 从零实现，再让它活起来

深度学习课程作业的展示网页。四个模型（MLP / CNN / ResNet / Attention）全部手写，
其中一个小网络被搬进浏览器，可以在页面上实时训练、拖动滑块看决策边界变化。

**零依赖：没有 npm 包、没有 CDN、没有构建步骤、没有后端。**
纯手写 HTML / CSS / Canvas 2D，整个仓库可以直接交给 GitHub Pages。

---

## 在线访问

部署后地址形如 `https://<用户名>.github.io/<仓库名>/`。

## 本地预览

```bash
python -m http.server 8842
# 打开 http://127.0.0.1:8842/
```

Windows 下也可以直接双击 `start.bat`（仅本机）或 `start-lan.bat`（局域网内其他设备也能看）。

> 直接双击 `index.html` 也能看，但浏览器会拦截 `fetch` 读取实验数据，
> 「实验记录」一节会提示数据未加载。用本地服务器最稳。

## 文件结构

```
.
├── index.html                  页面结构
├── start.bat / start-lan.bat   本地预览（本机 / 局域网）
├── .nojekyll                   让 GitHub Pages 跳过 Jekyll 处理
└── assets/
    ├── css/style.css           全部样式（无框架）
    ├── js/hero.js              手写 3D 投影 + 神经网络场景
    ├── js/lab.js               浏览器内 MLP 训练（前向/反向/动量 SGD 全手写）
    ├── js/main.js              导航、揭示动画、实验结果渲染
    └── data/experiments.json   真实实验指标
```

## 实验数据从哪来

`assets/data/experiments.json` 不是手写的，是真实跑出来的：

- `mlp`：784→512→256→10，`lr=0.5` + 每轮 ×0.9 指数衰减，FashionMNIST 24 轮，最佳 **88.7%**（第 22 轮）
- `mlpRaw`：同一份代码但 `lr=0.5` 恒定 —— **第 18 轮发散**（loss 冲到 5.27×10⁶），保留成页面里的「踩坑记录」
- `cnn`：LeNet 风格基线（6→16 通道），8 轮，85.7%
- 含混淆矩阵与 12 张测试样例（9 张预测正确 + 3 张真实误判）的 base64 PNG

生成脚本放在作业项目的 `experiments/` 目录里（`train_baseline.py`、`train_fixed.py`），
不在本仓库中；本仓库只包含生成好的静态数据，所以部署时不需要 Python 环境。

## 交互说明

| 位置 | 能做什么 |
| --- | --- |
| 首屏 | 移动鼠标，3D 网络随视角轻微偏转；滚动时整体后撤 |
| 模型卡片 | 悬停有辉光跟随，按钮展开真实代码 |
| 实时实验室 | 换数据集 / 激活函数 / 学习率 / 隐藏层宽度，训练立刻重启 |
| 实验室小技巧 | 把激活函数切到「线性」，决策边界会退化成一条直线 —— 为什么需要非线性 |
| 实验记录 | 混淆矩阵格子悬停显示「真实→预测」的样本数 |

## 视觉与交互的借鉴来源

页面代码是自己写的，交互范式参考了这些开源项目（页面底部有链接）：

- [TensorFlow Playground](https://github.com/tensorflow/playground)（Apache-2.0）—— 决策边界实时渲染
- [Transformer Explainer](https://github.com/poloclub/transformer-explainer)（MIT）—— 把模型内部拆开给人看
- [ConvNetJS](https://github.com/karpathy/convnetjs)（MIT）—— 浏览器内训练
- [CNN Explainer](https://github.com/poloclub/cnn-explainer)（MIT）—— 卷积过程可视化

没有复制它们的代码，也没有引入任何运行时依赖。

## 可访问性 / 性能

- 尊重 `prefers-reduced-motion`：关闭动画后仍可正常阅读与训练
- 两个 Canvas 在滚出视口时自动暂停 `requestAnimationFrame`
- 设备像素比上限 2，移动端按比例缩放

---

西南财经大学 · 统计与数据科学学院 · 深度学习课程作业 · 2026
