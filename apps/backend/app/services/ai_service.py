import logging
from io import BytesIO

import face_recognition
import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

logger = logging.getLogger(__name__)

MAX_IMAGE_DIMENSION = 1000


def encode_image_faces(image_content: bytes):
    image = Image.open(BytesIO(image_content))
    image = ImageOps.exif_transpose(image)

    if image.mode != "RGB":
        image = image.convert("RGB")

    if max(image.size) > MAX_IMAGE_DIMENSION:
        logger.info(f"Resizing large image: {image.size} -> max {MAX_IMAGE_DIMENSION}")
        image.thumbnail((MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION), Image.LANCZOS)

    image_np = np.array(image)
    return face_recognition.face_encodings(image_np)


def get_face_encodings(image_content: bytes):
    try:
        return encode_image_faces(image_content)
    except UnidentifiedImageError:
        logger.warning("Failed to load image: invalid format")
        return []
    except Exception as e:
        logger.error(f"Error in face encoding: {str(e)}")
        return []
