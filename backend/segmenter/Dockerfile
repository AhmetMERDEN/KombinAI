FROM python:3.12-slim@sha256:df5f432ededef71dda688441d1e57f631b2427541ac6cce5cf65da41745d3f76
WORKDIR /app
RUN pip install --no-cache-dir --only-binary=:all: numpy==2.2.6 onnxruntime==1.23.2 Pillow==12.2.0
ADD --checksum=sha256:8d10d2f3bb75ae3b6d527c77944fc5e7dcd94b29809d47a739a7a728a912b491 https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2net.onnx /app/model.onnx
RUN chmod 444 /app/model.onnx
COPY server.py dataset.py framing.py geometry.py landmarks.py lighting.py ./
USER 65534:65534
CMD ["python", "-B", "server.py"]
