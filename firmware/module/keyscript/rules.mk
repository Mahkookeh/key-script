SRC += engine.c
OPT_DEFS += -DKS_TARGET=\"$(KEYBOARD)\"
ifdef KS_BUF
    OPT_DEFS += -DKS_BUF_SIZE=$(KS_BUF)
endif
ifdef KS_SAVE
    OPT_DEFS += -DKS_SAVE=$(KS_SAVE)
endif
ifdef KS_TAIL
    OPT_DEFS += -DKS_TAIL=$(KS_TAIL)
endif
ifdef KS_HOOK
    OPT_DEFS += -DKS_HOOK=$(KS_HOOK)
endif
ifdef KS_LAYERS
    OPT_DEFS += -DDYNAMIC_KEYMAP_LAYER_COUNT=$(KS_LAYERS)
endif
