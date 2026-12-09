import unittest
from app.services.hifdh_inventory import compact_inventory, validate_range


class InventoryTests(unittest.TestCase):
    def test_full_surahs_and_duplicate_records(self):
        rows=[{"surah":2,"ayah":a} for a in range(1,287)]
        rows += [{"surah":50,"ayah":a} for a in range(1,46)]
        rows.append({"surah":2,"ayah":1})
        state=compact_inventory(rows)
        self.assertEqual(state["total_memorised"],331)
        self.assertEqual(state["total_ayahs"],6236)
        self.assertEqual(state["ranges"],[
            {"surah":2,"first":1,"last":286},{"surah":50,"first":1,"last":45}
        ])

    def test_removal_preserves_other_surah(self):
        rows=[{"surah":50,"ayah":a} for a in range(1,46)]
        self.assertEqual(compact_inventory(rows)["total_memorised"],45)
        self.assertEqual(compact_inventory(rows)["ranges"],[{"surah":50,"first":1,"last":45}])

    def test_partial_ranges_remain_distinct(self):
        rows=[{"surah":2,"ayah":a} for a in [1,2,3,8,9,10]]
        self.assertEqual(compact_inventory(rows)["ranges"],[
            {"surah":2,"first":1,"last":3},{"surah":2,"first":8,"last":10}
        ])

    def test_validation(self):
        validate_range(2,1,286)
        validate_range(50,1,45)
        for args in [(0,1,1),(115,1,1),(2,0,1),(2,1,287),(50,1,46),(2,4,3),(True,1,1),(2,1.5,2)]:
            with self.assertRaises(ValueError):
                validate_range(*args)

    def test_empty_inventory(self):
        self.assertEqual(compact_inventory([]),{"total_memorised":0,"total_ayahs":6236,"ranges":[]})


if __name__ == "__main__":
    unittest.main()
