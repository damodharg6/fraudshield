package com.fraudshield.events;

import java.util.List;

/** The kinds of shop the model knows. The order must match CATEGORIES in features.py, because it is the code. */
public final class Category {

    public static final List<String> ALL = List.of(
            "entertainment",
            "food_dining",
            "gas_transport",
            "grocery_net",
            "grocery_pos",
            "health_fitness",
            "home",
            "kids_pets",
            "misc_net",
            "misc_pos",
            "personal_care",
            "shopping_net",
            "shopping_pos",
            "travel");

    private Category() {}
}
