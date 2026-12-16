from io import BytesIO
from unittest.mock import Mock

import pytest
from PIL import Image

from app.services import event_recognition as recognition

FACE = (50, 150, 150, 50)
SMALL = (60, 400, 110, 350)


def photo(width=2000):
    buffer = BytesIO()
    Image.new("L", (width, width // 2)).save(buffer, format="JPEG")
    return buffer.getvalue()


@pytest.fixture
def detector(monkeypatch):
    locations = Mock()
    monkeypatch.setattr(recognition.face_recognition, "face_locations", locations)
    encode = Mock(side_effect=lambda pixels, known_face_locations: list(known_face_locations))
    monkeypatch.setattr(recognition.face_recognition, "face_encodings", encode)
    return locations, encode


@pytest.mark.parametrize("passes", [[[FACE]], [[], [SMALL]]])
def test_selfie_retries_only_a_detection_miss(detector, passes):
    locate, encode = detector
    locate.side_effect = passes
    assert recognition.encode_selfie(photo()) == passes[-1][0]
    assert [call.kwargs["number_of_times_to_upsample"] for call in locate.call_args_list] == list(range(len(passes)))
    encode.assert_called_once()
    assert encode.call_args.args[0].shape == (500, 1000, 3)


@pytest.mark.parametrize("passes", [[[], []], [[FACE, SMALL]], [[], [FACE, SMALL]]])
def test_selfie_never_chooses_an_arbitrary_face(detector, passes):
    locate, encode = detector
    locate.side_effect = passes
    with pytest.raises(recognition.InvalidSelfie):
        recognition.encode_selfie(photo())
    encode.assert_not_called()


def test_group_photo_recovers_small_face_without_reencoding_existing_face(detector):
    locate, encode = detector
    locate.side_effect = [[FACE], [(78, 242, 241, 81), SMALL]]
    assert recognition.encode_event_photo(photo()) == [FACE, SMALL]
    assert [call.args[0].shape for call in encode.call_args_list] == [(500, 1000, 3), (800, 1600, 3)]


def test_small_image_has_no_redundant_pass_and_empty_is_valid(detector):
    locate, encode = detector
    locate.return_value = []
    assert recognition.encode_event_photo(photo(900)) == []
    locate.assert_called_once()
    encode.assert_not_called()


def test_failed_detail_pass_propagates_to_worker(detector):
    locate, _ = detector
    locate.side_effect = [[FACE], RuntimeError("detection failed")]
    with pytest.raises(RuntimeError):
        recognition.encode_event_photo(photo())


def test_invalid_bytes_are_a_selfie_error_and_an_import_failure():
    with pytest.raises(recognition.InvalidSelfie):
        recognition.encode_selfie(b"invalid")
    with pytest.raises(OSError):
        recognition.encode_event_photo(b"invalid")


def test_offline_event_search_caches_selfie_and_scores_best_face(tmp_path, monkeypatch):
    from app.evaluation import event_search
    from app.evaluation.models import FaceScore, ReferenceImage, Scan

    selfie = tmp_path / "selfie"
    selfie.write_bytes(b"reference")
    photo_path = tmp_path / "photo"
    photo_path.write_bytes(b"event")
    reference = ReferenceImage("ref", "person", selfie, "test")
    scan = Scan("scan", photo_path, "test", ("person",))
    adapter = event_search.EventSearchAdapter()
    encode = Mock(return_value=[0, 0])
    monkeypatch.setattr(event_search, "encode_selfie", encode)
    monkeypatch.setattr(event_search, "encode_event_photo", Mock(side_effect=[[[1, 0], [0, 0.25]], [[0.5, 0]], []]))
    assert adapter.search([reference], scan).scores == (FaceScore("person", -0.25),)
    assert adapter.search([reference], scan).scores == (FaceScore("person", -0.5),)
    assert not adapter.search([reference], scan).has_face
    encode.assert_called_once_with(b"reference")
