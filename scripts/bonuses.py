"""Бонусы для фильтра на странице. Править можно свободно, затем: npm run data

BONUSES: группа -> {название бонуса: что искать в эффекте узла}.
Условия вроде «while Shapeshifted» и «if you have Energy Shield» перед поиском отрезаются,
а эффекты для миньонов, спутников и тотемов считаются только в группе Allies.
"""
import re

BONUSES = {
    "Defence": {
        "Life": r"(increased|to) maximum Life\b|increased Life (and Mana )?(Regeneration|Recovery)(?! from Flasks)|Regenerate .*Life|(Recover|Gain) [^,]*\bLife\b|Recouped as Life|amount of Life Leeched|Damage Leeched|Leech .*Life \S+ faster|speed of Recoup",
        "Energy Shield": r"increased (maximum |maximum Life, Mana and |Armour, Evasion and )?Energy Shield|to maximum Energy Shield|faster start of Energy Shield|(Recover|Gain) [^,]*Energy Shield|(as|to) (extra )?(maximum )?Energy Shield$|Recouped as .*Energy Shield",
        "Armour": r"(?<!Break )\b\S+ (increased|more) Armour(?! Break)|\+\S+ to Armour|Armour also applies|as extra Armour|^Gain Armour",
        "Evasion": r"increased (Armour and |Armour, )?Evasion|\+\S+ to Evasion",
        "Deflection": r"Deflect",
        "Block": r"\bBlock\b",
        "Resistances": r"\+\S+ to .*Resistances?\b",
        "Stun Defence": r"Stun Threshold|Stun Recovery|Stun buildup empties|Cannot be (Light )?Stunned",
        "Ailment Defence": r"(Ailment|Freeze) Threshold|reduced .*(Shock|Chill|Ignite|Freeze|Bleeding|Poison).* on you|(Immune to|Cannot be) (Bleed|Poison|Shock|Chill|Freez|Froz|Ignit|Maim)",
    },
    "Damage": {
        "All Damage": r"^\S+ increased Damage$",
        "Attack Damage": r"increased (Melee |Projectile )?Attack Damage|increased .*Damage with (Bows?|Crossbows?|Quarterstaves|Spears?|Swords?|Axes|Maces|Flails|Daggers|One Handed|Two Handed|Attack)|Attacks deal .*Damage|increased Melee Damage|Damage with Attacks|Attacks Gain",
        "Spell Damage": r"(?<!reduced )Spell Damage|Spells (deal|Gain)",
        "Physical Damage": r"increased (Global )?Physical Damage|Extra Physical Damage|Magnitude of Impale|Impale Magnitude",
        "Fire Damage": r"increased .*\bFire Damage|Extra Fire Damage|Penetrates \S+ .*Fire Resistance",
        "Cold Damage": r"increased .*\bCold Damage|Extra Cold Damage|Penetrates \S+ .*Cold Resistance",
        "Lightning Damage": r"increased .*\bLightning Damage|Extra Lightning Damage|Penetrates \S+ .*Lightning Resistance",
        "Elemental Damage": r"increased .*\bElemental Damage|Extra Elemental Damage|Penetrates \S+ .*Elemental Resistances|Exposure",
        "Chaos Damage": r"increased .*\bChaos Damage|Extra Chaos Damage|Withered|Decay inflicted",
        "Critical Hits": r"increased .*Critical (Hit Chance|Damage)|to Critical Hit Chance|to .*Critical Damage Bonus",
        "Accuracy": r"increased Accuracy|\+\S+ to Accuracy|reduced penalty to Accuracy",
        "Area of Effect": r"(increased|more) (?!Presence).*(?<!Presence )Area of Effect|increased (Spell )?Area Damage",
        "Projectiles": r"Projectile|Pierce|\bChain\b|\bFork\b",
    },
    "Speed": {
        "Attack Speed": r"increased (Attack|Skill|Attack and Cast) Speed",
        "Cast Speed": r"increased (Cast|Skill|Attack and Cast) Speed",
        "Movement Speed": r"increased Movement Speed(?! Penalty)|reduced Movement Speed Penalty",
        "Cooldowns": r"increased .*Cooldown Recovery",
    },
    "Effects on enemies": {
        "Bleeding": r"Bleed",
        "Poison": r"Poison",
        "Ignite": r"Ignit|Flammability|Burning",
        "Freeze & Chill": r"Freeze(?! Threshold)|Chill",
        "Shock & Electrocute": r"Shock|Electrocut",
        "Stun": r"Stun Buildup|Heavy Stun\b(?! buildup)|Daze",
        "Armour Break": r"Armour Break(?! taken)|Break .*Armour|Broken Armour",
        "Curses & Marks": r"Curse|\bMark",
        "Ailments": r"Ailments",
        "Blind": r"Blind",
        "Slow & Pin": r"Slow Magnitude|\bPin|Immobilis|Hinder|Maim",
    },
    "Resources": {
        "Mana": r"increased (Life and )?Mana (Regeneration|Recovery|Cost Efficiency)|(increased|to) maximum (Life, )?Mana|Regenerate .*Mana|(Recover|Gain) [^,]*\bMana\b|Recouped as .*Mana|Mana Leeched|Leech .*Mana \S+ faster",
        "Spirit & Reservation": r"Reservation Efficiency|to Spirit\b|increased Spirit\b",
        "Flasks & Charms": r"Flask|Charm",
        "Charges": r"(Power|Frenzy|Endurance) Charge|Charge Duration",
        "Rage": r"\bRage\b",
        "Attributes": r"to (Strength|Dexterity|Intelligence|any Attribute|all Attributes)|increased (Strength|Dexterity|Intelligence|Attributes)",
    },
    "Allies": {
        "Minions": r"Minion|Command Skill|Offering|Puppet Master",
        "Companions": r"Companion",
        "Totems": r"Totem|Ballista",
    },
    "Weapons": {
        "Bows": r"\bBows?\b|Arrow|Quiver",
        "Crossbows": r"Crossbow",
        "Spears": r"\bSpears?\b",
        "Quarterstaves": r"Quarterstaff|Quarterstaves",
        "Swords": r"\bSwords?\b|Ready Stance|Readied|Buried Blade",
        "Axes": r"\bAxes?\b",
        "Maces": r"\bMaces?\b",
        "Flails": r"\bFlails?\b",
        "Daggers": r"\bDaggers?\b",
        "Two-Handed": r"Two Handed",
        "Dual Wielding": r"Dual Wield",
        "Shields": r"\bShields?\b(?<!Energy Shield)|Blocking",
    },
    "Playstyle": {
        "Warcries": r"Warcr|Empowered",
        "Traps & Hazards": r"\bTraps?\b|Hazard",
        "Grenades": r"Grenade",
        "Triggered Skills": r"Trigger(ed)? (Skill|Spell)|Meta Skill|Invocat",
        "Presence & Auras": r"Presence Area|\bAura",
        "Shapeshifting": r"Shapeshift",
        "Skill Duration": r"increased Skill Effect Duration",
    },
}

# Здесь важно само упоминание, даже в условии: «Damage while Shapeshifted» и есть бонус для зверя
WHOLE = {"Allies", "Weapons", "Playstyle"}
# Защита от яда и штрафы не усиливают яд
NOT_OFFENCE = re.compile(r"\bon you\b|^(Immune|Remove|You cannot be|Cannot be)|cannot inflict|^\S+ reduced (?!.*Movement|.*Penalty)")
MARKUP = re.compile(r"\[(?:[^\]|]*\|)?([^\]]*)\]")
CONDITION = re.compile(r"(?<=\S)\s(while|if|when|whenever|per|for each|for every|against|during|after|unless|based on)\b.*", re.S)
OTHERS = re.compile(r"^(Your )?(Minions?|Companions?|Totems?|Shades?|Offerings?|Allies|Enemies|Ballistas?|Spectres?|Sentinels?)\b|Damage (from Hits )?is taken from|\b(Totem|Ballista|Minion|Companion|Shade|Offering) |by Totems")


def bonuses_of(stats):
    """Какие бонусы даёт узел с такими эффектами."""
    lines = [part.replace("\n", " ") for s in stats for part in re.split(r"\n(?=[A-Z0-9+])", MARKUP.sub(r"\1", s))]
    own = [l for l in (CONDITION.sub("", l) for l in lines) if not OTHERS.search(l)]
    offence = [l for l in own if not NOT_OFFENCE.search(l)]

    def where(group):
        return lines if group in WHOLE else offence if group in ("Damage", "Effects on enemies") else own
    return [title for group, items in BONUSES.items() for title, rule in items.items()
            if any(re.search(rule, l, re.I) for l in where(group))]
