"""Mounted over the upstream test file only during the negative control."""
import pytest


@pytest.mark.parametrize("case", range(11))
def test_code_option_control(case):
    assert case != 0
