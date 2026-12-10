"""
Chuyển hai model liveness MiniFASNet (.pth) của Silent-Face-Anti-Spoofing sang ONNX. Chỉ chạy trong stage build
của Dockerfile, từ thư mục gốc của repo đó (để import src.model_lib và src.utility).

    python export_minifasnet.py <repo_dir> <out_dir>
"""
import os
import sys
from collections import OrderedDict

import torch

repo, out_dir = sys.argv[1], sys.argv[2]
sys.path.insert(0, repo)

from src.model_lib.MiniFASNet import MiniFASNetV1, MiniFASNetV1SE, MiniFASNetV2, MiniFASNetV2SE  # noqa: E402
from src.utility import get_kernel, parse_model_name  # noqa: E402

MODELS = {"MiniFASNetV1": MiniFASNetV1, "MiniFASNetV2": MiniFASNetV2,
          "MiniFASNetV1SE": MiniFASNetV1SE, "MiniFASNetV2SE": MiniFASNetV2SE}
TARGETS = {"2.7_80x80_MiniFASNetV2.pth": "minifasnet_v2_2.7.onnx",
           "4_0_0_80x80_MiniFASNetV1SE.pth": "minifasnet_v1se_4.0.onnx"}

os.makedirs(out_dir, exist_ok=True)
for source, target in TARGETS.items():
    height, width, model_type, _ = parse_model_name(source)
    model = MODELS[model_type](conv6_kernel=get_kernel(height, width))
    state = torch.load(os.path.join(repo, "resources", "anti_spoof_models", source), map_location="cpu")
    # Checkpoint lưu từ DataParallel có tiền tố "module.".
    state = OrderedDict((k[7:] if k.startswith("module.") else k, v) for k, v in state.items())
    model.load_state_dict(state)
    model.eval()
    torch.onnx.export(model, torch.zeros(1, 3, height, width), os.path.join(out_dir, target),
                      input_names=["input"], output_names=["logits"], opset_version=13)
    print(f"exported {source} -> {target}")
